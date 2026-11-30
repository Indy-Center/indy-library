/**
 * COPIED from the CMS: `Indy-Center/payload`, `src/courseware/document.ts`. That file is the
 * contract; this is its copy. Change it there first, then copy it here, and change the test
 * fixtures (`src/lib/testing/fixtures.ts`) with it. When a document changes shape, bump
 * `SHAPE_VERSION` in `./index.ts` as well. Nothing below is the library's own invention.
 *
 * What the CMS serves to the library (and, in release 2, training-tools): the contract.
 *
 * Three reads, each with the server credential in `LIBRARY_API_TOKEN` as a bearer token:
 *
 * - `GET /api/courseware/courses` lists every course with the version numbers it has.
 * - `GET /api/courseware/courses/:code/current` or `/draft` is one whole course version, or a 404
 *   when the course has none.
 * - `GET /api/courseware/catalogue` is the task tree, frameworks, competencies and sources,
 *   for task and competency pages, and the credentials Indy issues.
 *
 * Teacher notes and course authors are included. The library decides what each reader sees;
 * nothing here is ever sent to a browser as it stands.
 */

export type CourseSummary = {
	id: string;
	code: string;
	title: string;
	/** Identity CIDs of the course's authors. */
	authors: string[];
	/** Null until a version of the course has been published. */
	currentVersion: { id: string; number: number } | null;
	/** The newest draft version, if there is one. */
	draftVersion: { id: string; number: number } | null;
};

export type CourseList = { courses: CourseSummary[] };

/** One point of a grading scale, numbered from 1 in the scale's order (lowest first). */
export type GradePoint = { position: number; label: string; description: string };

/** A task as a lesson plan or scenario points at it. `number` comes from the tree, e.g. "2.3.1". */
export type TaskRef = { id: string; number: string; name: string };

/**
 * One task a lesson plan covers, in the lesson plan's order. A task whose children are in the
 * lesson plan may carry no statements, and then stands as a heading over them.
 */
export type LessonPlanTask = {
	id: string;
	task: TaskRef;
	required: boolean;
	/** What the student knows and what they do; empty strings when unset. */
	statements: { knowledge: string; skill: string };
	teacherNotes: string;
};

/** A link a lesson plan offers (decisions 0067, 0074). */
export type LessonPlanResource = {
	id: string;
	title: string;
	url: string;
	/** For teachers only, the whole resource. */
	teacherOnly: boolean;
	/** A note for teachers on this resource, on any resource. */
	note: string;
};

export type Difficulty = 'easy' | 'medium' | 'hard';

/** Something that happens during a scenario, tagged with the difficulty it first appears at. */
export type ScenarioEvent = {
	id: string;
	difficulty: Difficulty;
	callsign: string;
	aircraftType: string;
	description: string;
};

export type Scenario = {
	id: string;
	name: string;
	airport: string;
	/** vNAS position ids, looked up in the catalogue's `positions` (decision 0060). */
	studentPosition: string;
	teacherPosition: string;
	description: string;
	/** In the scenario's order. */
	events: ScenarioEvent[];
	/** The scenario's link or ID in ATCTrainer; empty when unset. */
	atctrainer: string;
	/** Retired scenarios are still served. */
	retired: boolean;
};

/** A Lexical editor state as the CMS stores it. */
export type LexicalBody = Record<string, unknown>;

export type LessonPlan = {
	id: string;
	code: string;
	title: string;
	description: string;
	/** The rich-text body as HTML, written in the CMS. Images point at the public media store. */
	bodyHtml: string;
	/** The same body as Lexical JSON, or null. */
	body: LexicalBody | null;
	/** Minutes. */
	time: number | null;
	isExam: boolean;
	minimum: GradePoint | null;
	tasks: LessonPlanTask[];
	resources: LessonPlanResource[];
	/**
	 * The lesson outline (decisions 0077, 0078): its top-level outline items in order; [] when
	 * there is none. Items nest at most three levels deep. Teacher notes are for teachers only.
	 */
	outline: OutlineItem[];
	scenarios: Scenario[];
};

export type OutlineItem = {
	/** The item's row id. */
	id: string;
	title: string;
	/** Plain multi-line text as stored; '' when unset. */
	body: string;
	/** '' when unset. */
	teacherNote: string;
	/** Ids of rows in this lesson plan's `resources`, in pick order. */
	resources: string[];
	/** In order; [] when none, and always [] at the third level. */
	items: OutlineItem[];
};

export type Module = { id: string; title: string; description: string; lessonPlans: LessonPlan[] };

export type PositionType = 'DEL' | 'GND' | 'TWR' | 'APP' | 'DEP' | 'CTR' | 'FSS';

export type CourseVersionDocument = {
	/** The course, with what a student must do before enrolling and what it involves (0054). */
	course: {
		id: string;
		code: string;
		title: string;
		authors: string[];
		prerequisitesNote: string;
		/** Hours counted across all the listed position types together; null when none is asked. */
		consolidation: { hours: number; positionTypes: PositionType[] } | null;
		/** The rating exam the course ends in; null when it ends in none (0059). */
		ratingExam: 'S1' | 'S2' | 'S3' | 'C1' | null;
		/** The VATUSA Academy exam a student passes before training. */
		academyExam: 'S2' | 'S3' | 'C1' | null;
		/**
		 * The course's override if set, otherwise worked out from its live edition: one week per
		 * lesson plan of that edition, and 20% more rounded up (0058). Null with neither.
		 */
		estimatedWeeks: { min: number; max: number } | null;
		/** An https link. */
		moodleUrl: string | null;
		/**
		 * Credential codes a student holds before enrolling. Every row must be met; a row is met by
		 * holding any one of its credentials. Retired credentials stay named.
		 */
		prerequisites: { anyOf: string[] }[];
		/** The code of the credential finishing the course earns; no other course issues it. */
		credentialIssued: string | null;
	};
	version: {
		id: string;
		number: number;
		status: 'draft' | 'published';
		description: string;
		/** Minutes. */
		time: number | null;
		/** What a student must do to finish this edition. */
		completionStandard: string;
		updatedAt: string;
	};
	scale: { id: string; name: string; points: GradePoint[] } | null;
	defaultMinimum: GradePoint | null;
	modules: Module[];
};

export type Framework = { id: string; name: string; edition: string };

export type Competency = {
	id: string;
	frameworkId: string;
	sourceId: string;
	title: string;
	/** Empty for a heading, which cannot be mapped to. */
	text: string;
	parentId: string | null;
	sourceReference: string;
	rubricTheory: string;
	rubricPractical: string;
	/** For a USA competency, the GCAP code VATUSA pairs it with. */
	pairedGcapCode: string;
};

/** An outside document tasks cite (decision 0053). */
export type Source = {
	id: string;
	name: string;
	edition: string;
	/** An https link. */
	url: string;
};

/** A VATSIM controller rating that can bring a certification with it on arrival. */
export type ArrivalRating = 'S1' | 'S2' | 'S3' | 'C1' | 'C3' | 'I1' | 'I3';

export type CredentialKind = 'certification' | 'endorsement';

/** A certification or endorsement Indy issues (decision 0054). */
export type Credential = {
	id: string;
	/** Such as `S-GC` or `T2-CTR`. */
	code: string;
	kind: CredentialKind;
	name: string;
	description: string;
	/** A certification's place on the ladder, higher above lower; null for an endorsement. */
	rank: number | null;
	/** The ratings that grant a certification on arrival; empty for an endorsement. */
	grantedOnArrival: ArrivalRating[];
	/** No longer issued, though records may still name it. */
	retired: boolean;
};

/**
 * One of ZID's positions as the CMS copies it from vNAS Data Admin. It has every field of
 * Centerline's `PositionInfo`, so it goes to `setPositions` as it is.
 */
export type PublicPosition = {
	/** vNAS's id, the same its live controller feed uses. */
	id: string;
	/** Such as `IND_83_CTR`. */
	callsign: string;
	/** Such as `Falmouth 83`. */
	name: string;
	/**
	 * As controllers say it, such as `FLM 83`: vNAS's where it has one, else Indy's temporary one
	 * (`SDF LC`, `CRW N`, or a CMS admin's override); null where there is neither.
	 */
	shortName: string | null;
	/** Such as `Indy Center`. */
	radioName: string;
	/** In Hz: 128225000. */
	frequency: number;
	/**
	 * Such as `{ id: 'SDF', name: 'Louisville ATCT/TRACON', parent: { id: 'ZID', name: 'Indy
	 * Center' } }`; `parent` is null for a facility with none above it.
	 */
	facility: { id: string; name: string; parent: { id: string; name: string } | null };
	/** One of its facility's main positions. */
	starred: boolean;
	/**
	 * Credential codes a controller must hold to work it: the CMS admin's override if set, else
	 * worked out from its type. Every row must be met; a row is met by holding any one of its
	 * credentials. A certification is also met by any certification ranked higher (`Credential.rank`;
	 * an A-LC holder meets S-GC and A-GC), but an endorsement counts only when named. No rating is
	 * stored. Apps apply this; the CMS checks nothing against it.
	 */
	requiredCredentials: { anyOf: string[] }[];
	/** vNAS no longer lists it, though records may still name it. */
	retired: boolean;
};

export type CatalogueTask = {
	id: string;
	number: string;
	name: string;
	description: string;
	parentId: string | null;
	retired: boolean;
	/** What a student knows, and what they do, for this task. */
	knowledgeStatement: string;
	skillStatement: string;
	/**
	 * Every competency the task is mapped to, its own and those inherited from tasks above it.
	 * `fromTaskId` is the task the mapping is written on: this task's id, or an ancestor's.
	 */
	mappings: { competencyId: string; fromTaskId: string }[];
	/** `url` is the citation's own link, null when it has none (its source's then serves). */
	citations: { sourceId: string; place: string; title: string | null; url: string | null }[];
};

export type Catalogue = {
	frameworks: Framework[];
	competencies: Competency[];
	sources: Source[];
	/** Certifications by rank, then endorsements by code, retired ones included. */
	credentials: Credential[];
	/** ZID's positions by callsign, retired ones included. */
	positions: PublicPosition[];
	/** In tree order: each task follows its parent, siblings in their order. */
	tasks: CatalogueTask[];
};
