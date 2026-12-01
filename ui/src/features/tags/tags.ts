import type { components } from '../../../schema'

export type Tag = components['schemas']['Tag']
export type TagColor = 'Green' | 'Red' | 'Blue'

export const TAG_COLORS: { value: TagColor; translationKey: string }[] = [
    { value: 'Green', translationKey: 'color-green' },
    { value: 'Red', translationKey: 'color-red' },
    { value: 'Blue', translationKey: 'color-blue' },
]

/** The API stores colors as free text; anything unknown shows as green. */
export const toTagColor = (value: string): TagColor =>
    value === 'Red' || value === 'Blue' || value === 'Green' ? value : 'Green'

export const TAG_DOT_CLASS: Record<TagColor, string> = {
    Green: 'bg-green-500',
    Red: 'bg-red-500',
    Blue: 'bg-blue-500',
}

/** Whether another tag already has this name (case and surrounding spaces ignored). */
export const isTakenName = (name: string, tags: Tag[], exceptId?: string) => {
    const normalized = name.trim().toLowerCase()
    return normalized !== '' && tags.some((tag) => tag.id !== exceptId && tag.name.trim().toLowerCase() === normalized)
}
