/** What the top bar tells about the open thing as it is stored in the persona (round v59, 497:9228). */
export interface StoredDetails {
  /** Label and value, in the order shown. */
  rows: [label: string, value: string][]
  /** The thing's address in the persona's storage, once it is stored. */
  address?: string
}
