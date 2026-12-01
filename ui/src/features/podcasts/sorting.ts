import type { components } from '../../../schema'

type Filter = components['schemas']['Filter']

export enum Order {
    ASC = 'ASC',
    DESC = 'DESC',
}

export enum OrderCriteria {
    PUBLISHEDDATE = 'PUBLISHEDDATE',
    TITLE = 'TITLE',
}

export type OrderCriteriaSortingType = {
    sorting: OrderCriteria
    ascending: boolean
}

export const TITLE_ASCENDING: OrderCriteriaSortingType = { sorting: OrderCriteria.TITLE, ascending: true }
export const TITLE_DESCENDING: OrderCriteriaSortingType = { sorting: OrderCriteria.TITLE, ascending: false }
export const TIME_ASCENDING: OrderCriteriaSortingType = { sorting: OrderCriteria.PUBLISHEDDATE, ascending: true }
export const TIME_DESCENDING: OrderCriteriaSortingType = { sorting: OrderCriteria.PUBLISHEDDATE, ascending: false }

/** The podcast list filter before the user changed anything. */
export const getFiltersDefault = (): Filter => ({
    ascending: true,
    filter: 'PUBLISHEDDATE',
    only_favored: false,
    title: '',
    user_id: '',
})
