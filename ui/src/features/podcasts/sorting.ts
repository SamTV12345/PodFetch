export enum Order {
    ASC = 'ASC',
    DESC = 'DESC',
}

export enum OrderCriteria {
    PUBLISHEDDATE = 'PUBLISHEDDATE',
    TITLE = 'TITLE',
}

export type PodcastOrder = { sorting: OrderCriteria; ascending: boolean }

export const ORDER_OPTIONS: (PodcastOrder & { value: string; label: string })[] = [
    { value: 'date-asc', label: '1.1.-31.12', sorting: OrderCriteria.PUBLISHEDDATE, ascending: true },
    { value: 'date-desc', label: '31.12-1.1', sorting: OrderCriteria.PUBLISHEDDATE, ascending: false },
    { value: 'title-asc', label: 'A-Z', sorting: OrderCriteria.TITLE, ascending: true },
    { value: 'title-desc', label: 'Z-A', sorting: OrderCriteria.TITLE, ascending: false },
]

/** The saved order, or by date (oldest first) when none was saved. */
export const toPodcastOrder = (filter: { filter?: string | null; ascending: boolean }): PodcastOrder => ({
    sorting: filter.filter?.toUpperCase() === OrderCriteria.TITLE ? OrderCriteria.TITLE : OrderCriteria.PUBLISHEDDATE,
    ascending: filter.ascending,
})

export const orderOptionValue = (order: PodcastOrder) =>
    ORDER_OPTIONS.find((option) => option.sorting === order.sorting && option.ascending === order.ascending)?.value ??
    'date-asc'
