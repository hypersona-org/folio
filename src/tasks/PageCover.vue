<script setup lang="ts">
// The page cover of the Tasks board (v43 372:241): hills, a sun and a row of seedlings. A picture, not data.
const SEEDLINGS: [number, number][] = [[110, 96], [156, 92], [202, 88], [248, 96], [294, 92], [340, 88], [386, 96], [432, 92], [478, 88]]
</script>

<template>
  <div class="page-cover" aria-hidden="true">
    <svg width="1192" height="120" viewBox="0 0 1192 120" preserveAspectRatio="xMinYMid slice">
      <ellipse cx="180" cy="180" rx="260" ry="90" fill="#8cb88c" />
      <ellipse cx="610" cy="205" rx="310" ry="100" fill="#73a378" />
      <ellipse cx="1040" cy="185" rx="280" ry="100" fill="#99c294" />
      <circle cx="1007" cy="53" r="27" fill="#f7c766" />
      <rect v-for="[x, y] in SEEDLINGS" :key="x" :x="x" :y="y" width="3" height="22" rx="2" fill="#4d8054" />
    </svg>
  </div>
</template>
