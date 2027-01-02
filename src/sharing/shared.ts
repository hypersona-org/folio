import type { InjectionKey, ShallowRef } from 'vue'
import { inject, shallowRef } from 'vue'
import { PATHS } from '@/suite/parts'
import type { SharedEntry, SharedKind, SharedWithYou } from './withme'

/** What other people share with the person, from App.vue: undefined while nobody is connected. */
export const SHARED: InjectionKey<Readonly<ShallowRef<SharedWithYou | undefined>>> = Symbol('shared')

export const useShared = (): Readonly<ShallowRef<SharedWithYou | undefined>> => inject(SHARED, () => shallowRef(), true)

export const KIND_ICONS = { page: 'page', deck: 'deck', list: 'todos' } as const satisfies Record<SharedKind, string>

/** Where Folio opens a thing someone shares: its address is in the hash, which no server sees. */
export const sharedHref = (entry: SharedEntry) => `${PATHS.shared}#${encodeURIComponent(entry.key)}`
