<script setup lang="ts">
import { computed } from "vue";

interface Segment {
  label: string;
  value: number;
  color: string;
}

const props = withDefaults(
  defineProps<{
    segments: Segment[];
    size?: number;
    thickness?: number;
    centerLabel?: string;
  }>(),
  { size: 160, thickness: 26, centerLabel: "" }
);

const total = computed(() => props.segments.reduce((a, s) => a + (Number(s.value) || 0), 0));
const empty = computed(() => total.value <= 0);
const r = computed(() => (props.size - props.thickness) / 2);
const circ = computed(() => 2 * Math.PI * r.value);
const c = computed(() => props.size / 2);

const arcs = computed(() => {
  if (empty.value) return [];
  let acc = 0;
  return props.segments
    .filter((s) => (Number(s.value) || 0) > 0)
    .map((s) => {
      const len = (Number(s.value) / total.value) * circ.value;
      const start = -acc;
      acc += len;
      return {
        ...s,
        len,
        offset: start,
        pct: (Number(s.value) / total.value) * 100,
      };
    });
});

function pctLabel(v: number): string {
  if (total.value <= 0) return "0%";
  return Math.round((v / total.value) * 100) + "%";
}
</script>

<template>
  <div class="flex items-center gap-5">
    <div class="relative shrink-0" :style="{ width: size + 'px', height: size + 'px' }">
      <svg :width="size" :height="size" xmlns="http://www.w3.org/2000/svg">
        <circle
          :cx="c"
          :cy="c"
          :r="r"
          fill="none"
          stroke="rgba(148,163,184,0.12)"
          :stroke-width="thickness"
        />
        <g transform="rotate(-90, c, c)">
          <circle
            v-for="(a, i) in arcs"
            :key="i"
            :cx="c"
            :cy="c"
            :r="r"
            fill="none"
            :stroke="a.color"
            :stroke-width="thickness"
            :stroke-dasharray="`${a.len} ${circ - a.len}`"
            :stroke-dashoffset="a.offset"
            stroke-linecap="butt"
          >
            <title>{{ a.label }} — {{ a.value }} ({{ pctLabel(a.value) }})</title>
          </circle>
        </g>
      </svg>
      <div
        class="absolute inset-0 flex flex-col items-center justify-center leading-none"
      >
        <span class="text-lg font-bold text-white font-mono">{{ total.toLocaleString("id-ID") }}</span>
        <span class="text-[9px] text-slate-500 mt-1">{{ centerLabel }}</span>
      </div>
    </div>

    <ul class="flex-1 space-y-1.5 min-w-0">
      <li
        v-for="(s, i) in segments"
        :key="i"
        class="flex items-center justify-between gap-3 text-[11px]"
      >
        <span class="inline-flex items-center gap-1.5 text-slate-300 min-w-0">
          <span class="w-2 h-2 rounded-sm shrink-0" :style="{ background: s.color }"></span>
          <span class="truncate">{{ s.label }}</span>
        </span>
        <span class="font-mono text-slate-400 shrink-0">
          {{ (Number(s.value) || 0).toLocaleString("id-ID") }} ({{ pctLabel(Number(s.value) || 0) }})
        </span>
      </li>
    </ul>
  </div>
</template>