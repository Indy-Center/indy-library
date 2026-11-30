import { mdiBookOpenVariant } from '@mdi/js';

/**
 * The library's sections: the welcome page's cards, the header's nav, the footer's Library column
 * and the error page's links. Left untyped so it fits both `NavItem` and `ErrorPageLink`.
 */
export const SECTIONS = [{ label: 'Courses', href: '/courses', icon: mdiBookOpenVariant }];
