/** The fields a notice's link can go to (D234). */
export type Field = "email" | "openalex" | "ncbi";
export const fieldId = (field: Field) => `settings-${field}`;
