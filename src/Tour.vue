<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";

const props = defineProps<{
  index: number;
  steps: { target: string; title: string; body: string; action?: string }[];
}>();
const emit = defineEmits<{ go: [number]; exit: [] }>();
const step = computed(() => props.steps[props.index]);
const card = ref<HTMLElement>();
const ring = ref({});
const box = ref({});
const mask = ref("");
let target: HTMLElement | null = null;
let frame = 0;
function align() {
  if (!target || !card.value) return;
  const r = target.getBoundingClientRect(),
    w = document.documentElement.clientWidth;
  const left = Math.max(4, r.left - 5),
    right = Math.min(w - 4, r.right + 5),
    top = r.top - 5,
    bottom = r.bottom + 5;
  ring.value = {
    left: left + "px",
    top: top + "px",
    width: right - left + "px",
    height: bottom - top + "px",
  };
  mask.value =
    "polygon(0 0,100% 0,100% 100%,0 100%,0 0," +
    [
      left + "px " + top + "px",
      left + "px " + bottom + "px",
      right + "px " + bottom + "px",
      right + "px " + top + "px",
      left + "px " + top + "px",
    ].join(",") +
    ")";
  const h = card.value.offsetHeight,
    cw = card.value.offsetWidth;
  const y = bottom + h + 24 <= innerHeight ? bottom + 12 : top - h - 12;
  box.value = {
    left: Math.max(12, Math.min(w - cw - 12, (left + right - cw) / 2)) + "px",
    top: Math.max(10, Math.min(innerHeight - h - 10, y)) + "px",
  };
}
function position() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(align);
}
async function focusStep() {
  await nextTick();
  target = document.querySelector<HTMLElement>(step.value.target);
  if (!target) {
    emit("exit");
    return;
  }
  const r = target.getBoundingClientRect();
  const space = (card.value?.offsetHeight || 200) + 30;
  if (
    r.top < 10 ||
    r.bottom > innerHeight - 10 ||
    (r.top < space && innerHeight - r.bottom < space)
  ) {
    window.scrollBy({ top: r.top - 32, behavior: "instant" });
  }
  align();
  card.value?.focus({ preventScroll: true });
}
function key(e: KeyboardEvent) {
  if (document.querySelector("dialog[open]")) return;
  if (e.key === "Escape") emit("exit");
  if (e.key === "Tab") {
    const items = [
      ...(target?.matches("button,select")
        ? [target]
        : Array.from(
            target?.querySelectorAll<HTMLElement>("button,select,input") || [],
          )),
      ...Array.from(card.value!.querySelectorAll("button")),
    ].filter((el) => !el.matches(":disabled"));
    const pos = items.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    items[(pos + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus({
      preventScroll: true,
    });
  }
}
watch(() => props.index, focusStep, { flush: "post" });
onMounted(() => {
  focusStep();
  window.addEventListener("resize", focusStep);
  window.addEventListener("scroll", position);
  window.addEventListener("keydown", key);
});
onUnmounted(() => {
  cancelAnimationFrame(frame);
  window.removeEventListener("resize", focusStep);
  window.removeEventListener("scroll", position);
  window.removeEventListener("keydown", key);
});
</script>
<template>
  <div
    class="shade"
    :style="{ clipPath: mask }"
    @wheel.prevent
    @touchmove.prevent
  ></div>
  <div class="spot" :style="ring"></div>
  <section
    class="coach"
    ref="card"
    tabindex="-1"
    role="dialog"
    aria-labelledby="tour-heading"
    :style="box"
  >
    <div class="between">
      <small>操作導覽　{{ index + 1 }} / {{ steps.length }}</small
      ><button class="link" @click="emit('exit')">結束導覽</button>
    </div>
    <div class="progress">
      <span :style="{ width: (100 * (index + 1)) / steps.length + '%' }"></span>
    </div>
    <div aria-live="polite">
      <h3 id="tour-heading">{{ step.title }}</h3>
      <p>{{ step.body }}</p>
    </div>
    <div class="between">
      <button :disabled="index === 0" @click="emit('go', index - 1)">
        上一步
      </button>
      <button class="primary" @click="emit('go', index + 1)">
        {{
          step.action || (index === steps.length - 1 ? "完成導覽" : "下一步")
        }}
      </button>
    </div>
  </section>
</template>
<style scoped>
.shade,
.spot,
.coach {
  position: fixed;
  z-index: 70;
}
.shade {
  inset: 0;
  background: #0f213aa6;
}
.spot {
  pointer-events: none;
  border: 3px solid #70bdff;
  border-radius: 11px;
  box-shadow: 0 0 0 2px white;
}
.coach {
  width: min(350px, calc(100vw - 24px));
  padding: 17px 20px;
  outline: none;
  max-height: calc(100dvh - 20px);
  overflow: auto;
  box-shadow: 0 12px 36px #081e4240;
}
.progress {
  background: #e4edf7;
  border-radius: 3px;
  margin: 8px 0 14px;
}
.progress span {
  display: block;
  background: #1853a5;
  height: 4px;
  border-radius: 3px;
}
.coach small {
  font-weight: 700;
  color: #1853a5;
}
.coach p {
  font-size: 14px;
  margin: 6px 0 15px;
  color: #425870;
}
@media (max-height: 500px) {
  .coach {
    padding: 10px 14px;
  }
  .progress {
    margin: 3px 0;
  }
  .coach p {
    margin: 4px 0;
  }
}
</style>
