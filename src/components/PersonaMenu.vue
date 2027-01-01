<script setup lang="ts">
import { Switch } from '@/components/ui/switch'

// `rawSwitch` shows the raw data switch, for a part that has one.
defineProps<{ appName: string, personaName: string, lost: boolean, sending?: boolean, rawSwitch: boolean, rawData: boolean }>()
defineEmits<{ 'close': [], 'another': [], 'manage': [], 'raw-data': [value: boolean], 'disconnect': [] }>()
</script>

<template>
  <button type="button" class="menu-away" aria-label="Close the menu" tabindex="-1" @click="$emit('close')" />
  <div class="persona-menu" role="menu" aria-labelledby="menu-persona" @keydown.esc="$emit('close')">
    <div class="menu-persona">
      <p class="menu-eyebrow">
        Your Hypersona
      </p>
      <p id="menu-persona" class="menu-heading">
        {{ appName }} works in {{ personaName }}
      </p>
      <p class="menu-sub">
        <span class="dot" :class="{ off: lost }" />
        {{ lost ? 'Not connected' : 'Connected to your Hypersona' }}
      </p>
      <p class="menu-text">
        {{ appName }} sees only this persona. Your other personas stay private: Hypersona asks you which one to use.
      </p>
      <button type="button" class="menu-primary" role="menuitem" @click="$emit('another')">
        Switch persona
      </button>
    </div>
    <hr>
    <button type="button" class="menu-item" role="menuitem" @click="$emit('manage')">
      <span class="menu-title">Manage what {{ appName }} can see</span>
      <span class="menu-sub">Opens Hypersona</span>
    </button>
    <hr v-if="rawSwitch">
    <button
      v-if="rawSwitch"
      type="button"
      class="menu-item menu-switch-row menu-switch"
      role="menuitemcheckbox"
      :aria-checked="rawData"
      @click="$emit('raw-data', !rawData)"
    >
      <span class="menu-switch-text">
        <span class="menu-title">Show raw data</span>
        <span class="menu-sub">See each to-do as it is stored</span>
      </span>
      <!-- Only the look of a switch: the row is the menu item that a screen reader and the keyboard reach. -->
      <Switch as="span" :model-value="rawData" aria-hidden="true" tabindex="-1" class="pointer-events-none" />
    </button>
    <hr>
    <p v-if="sending" class="menu-item sending" role="status">
      <span class="sending-spin" aria-hidden="true" />Sending your last changes…
    </p>
    <button v-else type="button" class="menu-item menu-danger" role="menuitem" @click="$emit('disconnect')">
      <span class="menu-title">Disconnect {{ appName }}</span>
    </button>
  </div>
</template>
