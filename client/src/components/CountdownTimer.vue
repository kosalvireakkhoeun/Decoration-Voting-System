<script>
import { clockOffset, secondsLeft, formatTime } from '../clock.js';

export default {
  props: { deadline: String, serverTime: String, active: Boolean },
  emits: ['expired'],
  data: () => ({ tick: performance.now(), offset: 0, interval: null }),
  computed: {
    remaining() { return this.deadline && this.serverTime ? secondsLeft(this.deadline, this.offset, this.tick) : 0; },
    display() { return this.deadline ? formatTime(this.active ? this.remaining : 0) : '—:—:—'; }
  },
  watch: {
    serverTime: { immediate: true, handler(value) { if (value) { this.offset = clockOffset(value); this.tick = performance.now(); } } },
    remaining(value) { if (this.active && this.deadline && value === 0) this.$emit('expired'); },
    active(value) { if (value && this.deadline && this.remaining === 0) this.$emit('expired'); }
  },
  mounted() { this.interval = setInterval(() => { this.tick = performance.now(); }, 200); },
  beforeUnmount() { clearInterval(this.interval); }
};
</script>
<template><span class="countdown" role="timer" aria-label="Voting time remaining">{{ display }}</span></template>
