/** A resource an outline item uses, as the page links to it. */
export type OutlineResource = { id: string; title: string; url: string; teacherOnly: boolean };

/** An outline item as the page shows it: its picks are the resources themselves, in pick order. */
export type ShownOutlineItem = {
	id: string;
	title: string;
	body: string;
	/** Null for a reader who may not see it, and when there is none. */
	teacherNote: string | null;
	resources: OutlineResource[];
	items: ShownOutlineItem[];
};
