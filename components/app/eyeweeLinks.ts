/** Links from the dashboard into the eyewee app (see app/api/eyewee/open). */
export const openEyeweeHref = (to: string) => `/api/eyewee/open?to=${to}`;
export const askEyeweeHref = (question: string) => `/api/eyewee/open?to=chat&prompt=${encodeURIComponent(question.trim())}`;
