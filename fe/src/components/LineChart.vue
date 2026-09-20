<script setup lang="ts">
import { computed } from "vue";

interface Series {
  name: string;
  color: string;
  values: number[];
}

const props = withDefaults(
  defineProps<{
    series: Series[];
    labels?: string[];
    height?: number;
    unit?: string;
    precision?: number;
    yMin?: number;
    yMax?: number;
  }>(),
  {
    labels: () => [],
    height: 150,
    unit: "",
    precision: 0,
    yMin: undefined,
    yMax: undefined,
  }
);

let uidSeq = 0;
const uid = `lc${Date.now().toString(36)}-${++uidSeq}`;

const W = 520;
const PAD_L = 48;
const PAD_R = 16;
const PAD_T = 14;
const PAD_B = 26;

const flat = computed<number[]>(() =>
  props.series.flatMap((s) => s.values).filter((v) => v !== null && v !== undefined && !isNaN(v))
);

const empty = computed(
  () => props.series.length === 0 || flat.value.length === 0
);

const labels = computed<string[]>(
  () =>
    props.labels.length
      ? props.labels
      : props.series.length
        ? props.series[0].values.map((_, i) => String(i))
        : []
);

const n = computed(() => labels.value.length);

const axisMax = computed(() => {
  if (props.yMax !== undefined) return props.yMax;
  if (empty.value) return 100;
  const max = Math.max(...flat.value);
  return max <= 0 ? 100 : max * 1.08;
});
const axisMin = computed(() => {
  if (props.yMin !== undefined) return props.yMin;
  if (empty.value) return 0;
  const min = Math.min(...flat.value);
  return min > 0 ? 0 : min; // mulai dari 0 agar prosentase/kuantitas mudah dibaca
});
const span = computed(() => Math.max(1, axisMax.value - axisMin.value));

const innerW = computed(() => W - PAD_L - PAD_R);
const innerH = computed(() => props.height - PAD_T - PAD_B);
const baseY = computed(() => PAD_T + innerH.value);

function xAt(i: number): number {
  if (n.value <= 1) return PAD_L + innerW.value;
  return PAD_L + (i / (n.value - 1)) * innerW.value;
}
function yAt(v: number): number {
  return PAD_T + (1 - (v - axisMin.value) / span.value) * innerH.value;
}

function pathFor(values: number[]): string {
  return values
    .map((v, i) => {
      const y = isNaN(v) ? yAt(0) : yAt(v);
      return (i === 0 ? "M" : "L") + xAt(i).toFixed(1) + "," + y.toFixed(1);
    })
    .join(" ");
}

function areaFor(values: number[]): string {
  if (!values.length) return "";
  const p = pathFor(values);
  return `${p} L${xAt(values.length - 1).toFixed(1)},${baseY.value.toFixed(1)} L${xAt(0).toFixed(1)},${baseY.value.toFixed(1)} Z`;
}

function yTicks(): number[] {
  return [0, 0.25, 0.5, 0.75, 1].map((t) => axisMin.value + t * span.value);
}

function fmt(v: number): string {
  const p = props.precision;
  const s = p > 0 ? v.toFixed(p) : Math.round(v).toLocaleString("id-ID");
  return props.unit ? s + props.unit : s;
}

const xLabels = computed(() => {
  if (labels.value.length <= 2) return labels.value.map((text, i) => ({ text, x: xAt(i) }));
  const idx: number[] = [0, Math.floor((labels.value.length - 1) / 2), labels.value.length - 1];
  return idx.map((i) => ({ text: labels.value[i] || "", x: xAt(i) }));
});

const legend = computed(() => props.series.filter((s) => s.values.some((v) => !isNaN(v))));
</script>

<template>
  <div>
    <div v-if="empty" class="flex flex-col items-center justify-center text-slate-600 py-9 gap-1.5">
      <i class="fa-solid fa-chart-line text-slate-700 text-xl"></i>
      <span class="text-[11px]">Belum ada data untuk digambar</span>
    </div>
    <svg
      v-else
      :viewBox="`0 0 ${W} ${height}`"
      class="w-full h-auto"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <clipPath :id="`clip-${uid}`">
          <rect :x="PAD_L" :y="PAD_T" :width="innerW" :height="innerH" rx="3" />
        </clipPath>
        <linearGradient :id="`fade-${uid}`" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="legend[0]?.color || '#3b82f6'" stop-opacity="0.2" />
          <stop offset="100%" :stop-color="legend[0]?.color || '#3b82f6'" stop-opacity="0" />
        </linearGradient>
      </defs>

      <!-- gridlines + nilai sumbu Y -->
      <g v-for="(t, idx) in yTicks()" :key="idx">
        <line
          :x1="PAD_L"
          :x2="W - PAD_R"
          :y1="yAt(t)"
          :y2="yAt(t)"
          stroke="rgba(148,163,184,0.13)"
          stroke-width="1"
        />
        <text
          :x="PAD_L - 8"
          :y="yAt(t) + 3"
          text-anchor="end"
          font-size="9.5"
          fill="rgba(148,163,184,0.75)"
          font-family="ui-monospace, monospace"
        >
          {{ fmt(t) }}
        </text>
      </g>

      <!-- area isian untuk seri pertama -->
      <path
        v-if="legend.length"
        :d="areaFor(legend[0].values)"
        :fill="`url(#fade-${uid})`"
      />

      <g :clip-path="`url(#clip-${uid})`">
        <path
          v-for="s in legend"
          :key="s.name"
          :d="pathFor(s.values)"
          fill="none"
          :stroke="s.color"
          stroke-width="2"
          stroke-linejoin="round"
          stroke-linecap="round"
        />
        <g v-for="s in legend" :key="'dot-' + s.name">
          <circle
            v-for="(v, i) in s.values"
            :key="i"
            :cx="xAt(i)"
            :cy="yAt(isNaN(v) ? 0 : v)"
            r="2.2"
            :fill="s.color"
            opacity="0.9"
          >
            <title>{{ s.name }} — {{ isNaN(v) ? "n/a" : fmt(v) }}</title>
          </circle>
        </g>
      </g>

      <!-- label sumbu X -->
      <g v-for="(l, i) in xLabels" :key="'xl' + i">
        <text
          :x="l.x"
          :y="height - 9"
          text-anchor="middle"
          font-size="9.5"
          fill="rgba(148,163,184,0.75)"
          font-family="ui-monospace, monospace"
        >
          {{ l.text }}
        </text>
      </g>
    </svg>

    <div v-if="legend.length" class="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 px-0.5">
      <span
        v-for="s in legend"
        :key="s.name"
        class="inline-flex items-center gap-1.5 text-[10.5px] text-slate-400"
      >
        <span class="w-2.5 h-2.5 rounded-sm inline-block" :style="{ background: s.color }"></span>
        <span>{{ s.name }}</span>
      </span>
    </div>
  </div>
</template>