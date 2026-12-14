//! Moving an MP4's `moov` box behind its media data, so tags can be written
//! without loading the episode into memory.
//!
//! Podcast M4A files and YouTube downloads are usually "fast start": `moov`
//! (the index, where tags live) comes before `mdat` (the audio). When the
//! tags grow, mp4ameta shifts everything after `moov` and reads all of it
//! into memory to do so: the whole episode, hundreds of MB for a long one
//! (#2468). With `moov` at the end, growing it moves nothing.
//!
//! [`move_moov_behind_media`] copies `moov` to the end of the file and turns
//! the old one into a `free` box of the same size. `mdat` stays where it is,
//! byte for byte, so the absolute offsets in `stco`/`co64` stay right and
//! nothing but `moov` (an index, kilobytes to a few MB) is ever in memory.

use std::fs::{File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;

/// A `moov` larger than this is not an index we expect; leave the file alone.
const MAX_MOOV: u64 = 64 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct TopLevelBox {
    pub kind: [u8; 4],
    pub offset: u64,
    pub size: u64,
}

/// What [`move_moov_behind_media`] did.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Relocation {
    /// `moov` was before `mdat` and now is at the end.
    Moved,
    /// `moov` already comes after `mdat`: tags can be written in place.
    AlreadyBehind,
    /// A layout this doesn't handle (fragmented, no `moov`/`mdat`, a box
    /// running to the end of the file, a huge `moov`); the file is untouched.
    Unsupported,
}

/// The top-level boxes of an MP4 file, in file order. A box of size 0 runs
/// to the end of the file and is reported with that size.
pub(crate) fn top_level_boxes(file: &mut File) -> io::Result<Vec<TopLevelBox>> {
    let length = file.seek(SeekFrom::End(0))?;
    let mut boxes = Vec::new();
    let mut offset: u64 = 0;
    while length - offset >= 8 {
        file.seek(SeekFrom::Start(offset))?;
        let mut header = [0u8; 8];
        file.read_exact(&mut header)?;
        let size32 = u64::from(u32::from_be_bytes([
            header[0], header[1], header[2], header[3],
        ]));
        let kind = [header[4], header[5], header[6], header[7]];
        let (size, header_size) = match size32 {
            0 => (length - offset, 8),
            1 => {
                let mut large = [0u8; 8];
                file.read_exact(&mut large)?;
                (u64::from_be_bytes(large), 16)
            }
            size => (size, 8),
        };
        // Sizes come from the server: never trust them to add up.
        let end = offset.checked_add(size);
        if size < header_size || end.is_none_or(|end| end > length) {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                format!(
                    "box {} at {offset} has an impossible size {size}",
                    String::from_utf8_lossy(&kind)
                ),
            ));
        }
        boxes.push(TopLevelBox { kind, offset, size });
        if size32 == 0 {
            break;
        }
        offset += size;
    }
    Ok(boxes)
}

/// Moves `moov` to the end of the file (see the module docs). Leaves the
/// file as it was when it can't: nothing is written before every check
/// passed, a failed append (a full disk) is cut off again, and the old
/// `moov` only becomes `free` once the copy is complete. A run that was cut
/// short between the two steps is finished by the next one.
pub fn move_moov_behind_media(path: &Path) -> io::Result<Relocation> {
    let mut file = OpenOptions::new().read(true).write(true).open(path)?;
    let boxes = top_level_boxes(&mut file)?;
    let all = |kind: &[u8; 4]| boxes.iter().filter(|b| &b.kind == kind).collect::<Vec<_>>();
    let (moovs, mdats) = (all(b"moov"), all(b"mdat"));

    // Fragmented files keep tags elsewhere.
    if !all(b"moof").is_empty() || mdats.is_empty() {
        return Ok(Relocation::Unsupported);
    }
    let last = boxes.last().expect("an mdat was found");
    let interrupted = moovs.len() == 2 && std::ptr::eq(moovs[1], last);
    if interrupted && same_bytes(&mut file, moovs[0], moovs[1])? {
        // The copy is complete; only the old moov was not retired yet.
        retire(&mut file, moovs[0])?;
        return Ok(Relocation::Moved);
    }
    let [moov] = moovs[..] else {
        return Ok(Relocation::Unsupported);
    };
    if std::ptr::eq(moov, last) {
        // Growing a moov at the end moves nothing.
        return Ok(Relocation::AlreadyBehind);
    }
    // A last box that ran "to the end" would swallow the appended moov.
    let length = file.seek(SeekFrom::End(0))?;
    if last.offset + last.size != length || moov.size > MAX_MOOV || has_size_zero(&mut file, last)?
    {
        return Ok(Relocation::Unsupported);
    }

    let mut index = vec![0u8; usize::try_from(moov.size).map_err(io::Error::other)?];
    file.seek(SeekFrom::Start(moov.offset))?;
    file.read_exact(&mut index)?;
    let appended = file
        .seek(SeekFrom::End(0))
        .and_then(|_| file.write_all(&index))
        .and_then(|()| file.sync_data());
    if let Err(error) = appended {
        // Half an index at the end would make the file unreadable for the
        // next run and for mp4ameta.
        file.set_len(length)?;
        return Err(error);
    }

    // Only now retire the old moov. Its size field stays, so every box after
    // it, mdat included, keeps its offset.
    retire(&mut file, moov)?;
    Ok(Relocation::Moved)
}

fn retire(file: &mut File, moov: &TopLevelBox) -> io::Result<()> {
    file.seek(SeekFrom::Start(moov.offset + 4))?;
    file.write_all(b"free")?;
    file.sync_data()
}

fn same_bytes(file: &mut File, a: &TopLevelBox, b: &TopLevelBox) -> io::Result<bool> {
    if a.size != b.size || a.size > MAX_MOOV {
        return Ok(false);
    }
    let read = |file: &mut File, at: &TopLevelBox| -> io::Result<Vec<u8>> {
        let mut bytes = vec![0u8; usize::try_from(at.size).map_err(io::Error::other)?];
        file.seek(SeekFrom::Start(at.offset))?;
        file.read_exact(&mut bytes)?;
        Ok(bytes)
    };
    Ok(read(file, a)? == read(file, b)?)
}

fn has_size_zero(file: &mut File, last: &TopLevelBox) -> io::Result<bool> {
    let mut size = [0u8; 4];
    file.seek(SeekFrom::Start(last.offset))?;
    file.read_exact(&mut size)?;
    Ok(u32::from_be_bytes(size) == 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    const FASTSTART: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/test-data/faststart.m4a");

    fn copy_of_fixture() -> std::path::PathBuf {
        let path = std::env::temp_dir().join(format!("podfetch-mp4-{}.m4a", uuid::Uuid::new_v4()));
        std::fs::copy(FASTSTART, &path).unwrap();
        path
    }

    fn boxes(path: &Path) -> Vec<TopLevelBox> {
        top_level_boxes(&mut File::open(path).unwrap()).unwrap()
    }

    fn named(boxes: &[TopLevelBox], kind: &[u8; 4]) -> Vec<TopLevelBox> {
        boxes.iter().filter(|b| &b.kind == kind).cloned().collect()
    }

    #[test]
    fn the_fixture_is_fast_start() {
        let found = boxes(Path::new(FASTSTART));
        assert!(named(&found, b"moov")[0].offset < named(&found, b"mdat")[0].offset);
    }

    #[test]
    fn moov_moves_behind_mdat_and_mdat_stays_byte_for_byte_where_it_was() {
        let path = copy_of_fixture();
        let before = std::fs::read(&path).unwrap();
        let old = boxes(&path);
        let old_moov = named(&old, b"moov")[0].clone();
        let old_mdat = named(&old, b"mdat")[0].clone();

        assert_eq!(move_moov_behind_media(&path).unwrap(), Relocation::Moved);

        let after = std::fs::read(&path).unwrap();
        let new = boxes(&path);
        let moov = named(&new, b"moov");
        assert_eq!(moov.len(), 1, "exactly one moov");
        assert_eq!(
            moov[0].offset,
            before.len() as u64,
            "appended at the old end"
        );
        assert_eq!(
            &after[moov[0].offset as usize..],
            &before[old_moov.offset as usize..(old_moov.offset + old_moov.size) as usize],
            "the index is copied unchanged",
        );
        assert_eq!(
            named(&new, b"mdat"),
            vec![old_mdat.clone()],
            "mdat did not move"
        );
        let media = old_mdat.offset as usize..(old_mdat.offset + old_mdat.size) as usize;
        assert_eq!(after[media.clone()], before[media], "media bytes unchanged");
        assert_eq!(
            named(&new, b"free")
                .iter()
                .find(|b| b.offset == old_moov.offset)
                .map(|b| b.size),
            Some(old_moov.size),
            "the old moov is a free box of the same size",
        );
        assert_eq!(after.len(), before.len() + old_moov.size as usize);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn a_second_run_changes_nothing() {
        let path = copy_of_fixture();
        move_moov_behind_media(&path).unwrap();
        let once = std::fs::read(&path).unwrap();

        assert_eq!(
            move_moov_behind_media(&path).unwrap(),
            Relocation::AlreadyBehind
        );
        assert_eq!(std::fs::read(&path).unwrap(), once);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn layouts_it_does_not_handle_are_left_alone() {
        let write = |boxes: &[(&[u8; 4], &[u8])]| {
            let path =
                std::env::temp_dir().join(format!("podfetch-mp4-{}.mp4", uuid::Uuid::new_v4()));
            let mut bytes = Vec::new();
            for (kind, body) in boxes {
                bytes.extend_from_slice(&((body.len() + 8) as u32).to_be_bytes());
                bytes.extend_from_slice(*kind);
                bytes.extend_from_slice(body);
            }
            std::fs::write(&path, &bytes).unwrap();
            (path, bytes)
        };
        let cases = [
            // fragmented
            vec![
                (b"ftyp", &b"isom"[..]),
                (b"moov", &b"x"[..]),
                (b"moof", &b"y"[..]),
                (b"mdat", &b"z"[..]),
            ],
            // no mdat
            vec![(b"ftyp", &b"isom"[..]), (b"moov", &b"x"[..])],
            // two moov
            vec![
                (b"moov", &b"x"[..]),
                (b"moov", &b"x"[..]),
                (b"mdat", &b"z"[..]),
            ],
        ];
        for case in cases {
            let (path, bytes) = write(&case);
            assert_eq!(
                move_moov_behind_media(&path).unwrap(),
                Relocation::Unsupported
            );
            assert_eq!(std::fs::read(&path).unwrap(), bytes, "untouched");
            let _ = std::fs::remove_file(path);
        }

        // mdat with size 0 runs to the end of the file.
        let path = std::env::temp_dir().join(format!("podfetch-mp4-{}.mp4", uuid::Uuid::new_v4()));
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&9u32.to_be_bytes());
        bytes.extend_from_slice(b"moov");
        bytes.push(1);
        bytes.extend_from_slice(&0u32.to_be_bytes());
        bytes.extend_from_slice(b"mdat");
        bytes.extend_from_slice(b"audio");
        std::fs::write(&path, &bytes).unwrap();
        assert_eq!(
            move_moov_behind_media(&path).unwrap(),
            Relocation::Unsupported
        );
        assert_eq!(std::fs::read(&path).unwrap(), bytes);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn a_broken_box_size_is_an_error_and_changes_nothing() {
        let path = std::env::temp_dir().join(format!("podfetch-mp4-{}.mp4", uuid::Uuid::new_v4()));
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&4000u32.to_be_bytes());
        bytes.extend_from_slice(b"moov");
        std::fs::write(&path, &bytes).unwrap();
        assert!(move_moov_behind_media(&path).is_err());
        assert_eq!(std::fs::read(&path).unwrap(), bytes);
        let _ = std::fs::remove_file(path);
    }

    fn file_of(boxes: &[(&[u8; 4], &[u8])]) -> (std::path::PathBuf, Vec<u8>) {
        let path = std::env::temp_dir().join(format!("podfetch-mp4-{}.mp4", uuid::Uuid::new_v4()));
        let mut bytes = Vec::new();
        for (kind, body) in boxes {
            bytes.extend_from_slice(&((body.len() + 8) as u32).to_be_bytes());
            bytes.extend_from_slice(*kind);
            bytes.extend_from_slice(body);
        }
        std::fs::write(&path, &bytes).unwrap();
        (path, bytes)
    }

    #[test]
    fn a_moov_between_two_mdats_is_moved_to_the_end_too() {
        // mp4ameta would otherwise read the second mdat into memory.
        let (path, before) = file_of(&[
            (b"ftyp", b"isom"),
            (b"mdat", b"first"),
            (b"moov", b"index"),
            (b"mdat", b"second"),
        ]);

        assert_eq!(move_moov_behind_media(&path).unwrap(), Relocation::Moved);

        let found = boxes(&path);
        assert_eq!(&found.last().unwrap().kind, b"moov");
        assert_eq!(named(&found, b"moov").len(), 1);
        let after = std::fs::read(&path).unwrap();
        assert_eq!(&after[29..33], b"free", "the old moov is retired");
        assert_eq!(&after[12..25], &before[12..25], "first mdat unchanged");
        assert_eq!(
            &after[25 + 13..before.len()],
            &before[25 + 13..],
            "second mdat unchanged"
        );
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn a_relocation_cut_short_before_retiring_the_old_moov_is_finished() {
        let path = copy_of_fixture();
        let before = std::fs::read(&path).unwrap();
        let moov = named(&boxes(&path), b"moov")[0].clone();
        // The state after the append, before "free" was written.
        let mut cut_short = before.clone();
        cut_short
            .extend_from_slice(&before[moov.offset as usize..(moov.offset + moov.size) as usize]);
        std::fs::write(&path, &cut_short).unwrap();

        assert_eq!(move_moov_behind_media(&path).unwrap(), Relocation::Moved);

        let after = std::fs::read(&path).unwrap();
        assert_eq!(
            after.len(),
            cut_short.len(),
            "nothing appended a second time"
        );
        assert_eq!(named(&boxes(&path), b"moov").len(), 1);
        assert_eq!(
            &after[moov.offset as usize + 4..moov.offset as usize + 8],
            b"free"
        );
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn trailing_bytes_after_the_last_box_leave_the_file_alone() {
        let (path, mut bytes) = file_of(&[(b"moov", b"x"), (b"mdat", b"z")]);
        bytes.extend_from_slice(b"junk");
        std::fs::write(&path, &bytes).unwrap();
        assert_eq!(
            move_moov_behind_media(&path).unwrap(),
            Relocation::Unsupported
        );
        assert_eq!(std::fs::read(&path).unwrap(), bytes);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn hostile_64_bit_sizes_are_errors_not_panics() {
        for large in [u64::MAX - 4, 12] {
            let (path, mut bytes) = file_of(&[(b"ftyp", b"isom")]);
            bytes.extend_from_slice(&1u32.to_be_bytes());
            bytes.extend_from_slice(b"mdat");
            bytes.extend_from_slice(&large.to_be_bytes());
            bytes.extend_from_slice(b"audio data");
            std::fs::write(&path, &bytes).unwrap();
            assert!(move_moov_behind_media(&path).is_err(), "size {large}");
            assert_eq!(std::fs::read(&path).unwrap(), bytes);
            let _ = std::fs::remove_file(path);
        }
    }
}
