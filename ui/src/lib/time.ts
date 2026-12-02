import i18n from 'i18next'
import TimeAgo from 'javascript-time-ago'
import de from 'javascript-time-ago/locale/de'
import en from 'javascript-time-ago/locale/en'
import es from 'javascript-time-ago/locale/es'
import fr from 'javascript-time-ago/locale/fr'
import pl from 'javascript-time-ago/locale/pl'
import zh from 'javascript-time-ago/locale/zh'

TimeAgo.addDefaultLocale(en)
for (const locale of [de, es, fr, pl, zh]) {
    TimeAgo.addLocale(locale)
}

let timeAgo = new TimeAgo('en-US')
i18n.on('languageChanged', (language) => {
    timeAgo = new TimeAgo(language)
})

/** "3 days ago", in the UI language; empty for a missing or invalid date. */
export const formatTime = (isoDate: string | null | undefined): string => {
    if (!isoDate || Number.isNaN(Date.parse(isoDate))) {
        return ''
    }
    return timeAgo.format(new Date(isoDate))
}
