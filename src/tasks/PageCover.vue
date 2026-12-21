<script setup lang="ts">
// The page cover of the Tasks board (v43 372:241): hills, a sun and a row of seedlings. A picture, not data.
const HILLS = [
  { cx: 180, cy: 180, rx: 260, ry: 90, fill: '#8cb88c' },
  { cx: 610, cy: 205, rx: 310, ry: 100, fill: '#73a378' },
  { cx: 1040, cy: 185, rx: 280, ry: 100, fill: '#99c294' },
]

/** Each seedling stands on the hill that is highest where it grows, a little below its edge. */
const SEEDLINGS = [150, 196, 242, 288, 334, 520, 566, 612, 658, 704].map(x => ({
  x,
  y: Math.min(...HILLS.filter(hill => Math.abs(x - hill.cx) < hill.rx).map(hill => hill.cy - hill.ry * Math.sqrt(1 - ((x - hill.cx) / hill.rx) ** 2))) + 3,
}))
</script>

<template>
  <div class="page-cover" aria-hidden="true">
    <svg width="1192" height="120" viewBox="0 0 1192 120" preserveAspectRatio="xMinYMid slice">
      <circle cx="1007" cy="53" r="27" fill="#f7c766" />
      <ellipse v-for="hill in HILLS" :key="hill.cx" v-bind="hill" />
      <g v-for="{ x, y } in SEEDLINGS" :key="x" :transform="`translate(${x} ${y})`">
        <path d="M0 0V-17" stroke="#4d8054" stroke-width="2.5" stroke-linecap="round" />
        <path d="M0 -9C-9 -8 -11 -13 -11 -17C-5 -18 0 -15 0 -9Z" fill="#4d8054" />
        <path d="M0 -13C8 -12 10 -17 10 -21C4 -22 0 -19 0 -13Z" fill="#5f9667" />
      </g>
    </svg>
  </div>
</template>
