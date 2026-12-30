# Backup and restore

PodFetch keeps its data in three places. Back up at least the first two.

| What                    | Where (installation guide)        | If it is lost                                                                                      |
|-------------------------|-----------------------------------|----------------------------------------------------------------------------------------------------|
| Database                | `./db`, or your PostgreSQL server | Subscriptions, users, listening progress, playlists, tags and settings are gone                    |
| Configuration           | `docker-compose.yml`              | You have to set the environment variables again                                                    |
| Episodes and covers     | `./podcasts`, or your S3 bucket   | Episodes can be downloaded again, as long as the feed still offers them. Old ones often are not |

The database holds API keys and the tokens of your notification channels. Keep
the backups as private as the server itself.

## SQLite

PodFetch writes new data to `podcast.db-wal` first and moves it to `podcast.db`
later. **Copying only `podcast.db` while PodFetch runs can lose the latest
changes or give you a damaged copy.** Use one of these two ways.

Stop PodFetch and copy the whole folder:

```bash
docker compose stop podfetch
tar czf podfetch-db-$(date +%F).tar.gz db
docker compose start podfetch
```

If your compose file uses a named volume (`podfetch-db:/app/db`), there is no
`db` folder next to it. Copy it out of the stopped container instead of the
`tar` line: `docker compose cp podfetch:/app/db ./podfetch-db-backup`

Or, without stopping it, let `sqlite3` on the host make a complete copy in one file:

```bash
sqlite3 db/podcast.db ".backup 'podfetch-$(date +%F).db'"
```

### Restore

1. Stop PodFetch: `docker compose stop podfetch`
2. Move the current `db` folder away, `podcast.db-wal` and `podcast.db-shm`
   included. An old `-wal` file next to a restored database damages it.
3. Unpack the archive (`tar xzf podfetch-db-….tar.gz`), or create `db` and copy
   the file into it as `db/podcast.db`.
4. If you run the container as another user (`user:` in the compose file), make
   sure that user may write to `db`.
5. Start it again: `docker compose start podfetch`

With a named volume there is no folder to move away in step 2. Create a new
volume by giving it another name in the compose file, run
`docker compose create podfetch`, copy the files in with
`docker compose cp ./podfetch-db-backup/. podfetch:/app/db` and start PodFetch.
The old volume stays as it was.

## PostgreSQL

With the names from `docker-compose-postgres.yml`:

```bash
docker compose exec -T postgres pg_dump -U postgres -Fc podfetch > podfetch-$(date +%F).dump
```

Restore into an empty database, while PodFetch is stopped:

```bash
docker compose stop podfetch
docker compose exec -T postgres dropdb -U postgres --if-exists podfetch
docker compose exec -T postgres createdb -U postgres podfetch
docker compose exec -T postgres pg_restore -U postgres -d podfetch < podfetch-….dump
docker compose start podfetch
```

`dropdb` deletes the current database, so make a dump of it first if there is
anything in it you may still need.

## MySQL and MariaDB

With the names from the [installation page](Installation.md), for MySQL with
`mysqldump` and `mysql` as the commands:

```bash
docker compose exec -T mariadb mariadb-dump -u podfetch -pchangeme --single-transaction podfetch > podfetch-$(date +%F).sql
```

The dump replaces the tables that exist, so restoring needs no empty database:

```bash
docker compose stop podfetch
docker compose exec -T mariadb mariadb -u podfetch -pchangeme podfetch < podfetch-….sql
docker compose start podfetch
```

## Episodes

Copy the `podcasts` folder with any tool, for example
`rsync -a podcasts/ /backup/podcasts/`. It is safe while PodFetch runs; files
named `.podfetch-download-….part` are unfinished downloads and can be left out.

The database stores the path of each file. After a restore, mount the folder at
the same path in the container as before (`/app/podcasts`, or your
`PODFETCH_FOLDER`).

With [S3](./S3.md), use versioning or replication of your bucket.

## Good to know

- Make a backup before you update. An update can change the database, and there
  is no way back to the older version without the backup.
- Restore with the version that made the backup, or a newer one.
- An OPML export contains your subscriptions only. It is handy for moving to
  another app, but it is not a backup.
- Try a restore once, before you need it.
