<script>
const slideDuration = 4000;

export default {
  props: { team: { type: Object, required: true }, rating: Number, disabled: Boolean, viewerOpen: Boolean },
  emits: ['rate', 'zoom'],
  data: () => ({ active: 0, touch: null, swiped: false, paused: false, hovered: false, keyboardFocus: false, pageHidden: false, reducedMotion: false, motionQuery: null, slideTimer: null }),
  computed: {
    canRotate() {
      return this.team.photos.length > 1 && !this.paused && !this.hovered && !this.keyboardFocus && !this.touch && !this.pageHidden && !this.reducedMotion && !this.viewerOpen;
    }
  },
  watch: {
    'team.photos'(photos) { this.active = Math.min(this.active, Math.max(0, photos.length - 1)); },
    canRotate() { this.scheduleSlide(); }
  },
  mounted() {
    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.readMotionPreference();
    this.readPageVisibility();
    this.motionQuery.addEventListener('change', this.readMotionPreference);
    document.addEventListener('visibilitychange', this.readPageVisibility);
    this.scheduleSlide();
  },
  beforeUnmount() {
    clearTimeout(this.slideTimer);
    this.motionQuery?.removeEventListener('change', this.readMotionPreference);
    document.removeEventListener('visibilitychange', this.readPageVisibility);
  },
  methods: {
    readMotionPreference() { this.reducedMotion = this.motionQuery.matches; },
    readPageVisibility() { this.pageHidden = document.hidden; },
    scheduleSlide() {
      clearTimeout(this.slideTimer);
      if (this.canRotate) this.slideTimer = setTimeout(() => { if (this.canRotate) this.move(1); }, slideDuration);
    },
    move(step) {
      const size = this.team.photos.length;
      if (size > 1) this.active = (this.active + step + size) % size;
      this.scheduleSlide();
    },
    startSwipe(event) {
      if (!event.isPrimary) return;
      this.swiped = false;
      if (event.pointerType === 'touch' && this.team.photos.length > 1) {
        this.touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }
    },
    endSwipe(event) {
      if (this.touch?.id !== event.pointerId) return;
      const dx = event.clientX - this.touch.x, dy = event.clientY - this.touch.y;
      this.touch = null;
      if (Math.abs(dx) < 35 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
      this.swiped = true;
      this.move(dx < 0 ? 1 : -1);
    },
    openPhoto(event) {
      if (this.swiped && event.detail !== 0) return;
      this.$emit('zoom', { photos: this.team.photos, name: this.team.name, active: this.active });
    }
  }
};
</script>

<template>
  <article class="team-card" :class="{ 'is-rated': rating }" :aria-labelledby="`team-${team.id}`">
    <header class="team-card-head"><span class="team-number">{{ String(team.number).padStart(2, '0') }}</span><h3 :id="`team-${team.id}`">{{ team.name }}</h3></header>
    <div v-if="team.photos.length" class="team-photo" role="region" :aria-label="`${team.name} photo gallery`" @pointerenter="hovered = $event.pointerType === 'mouse'" @pointerleave="hovered = false" @focusin="keyboardFocus = $event.target.matches(':focus-visible')" @focusout="!$event.currentTarget.contains($event.relatedTarget) && (keyboardFocus = false)" @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)">
      <button type="button" class="photo-open" :aria-label="`Enlarge ${team.name} photo ${active + 1}`" @pointerdown="startSwipe" @pointerup="endSwipe" @pointercancel="touch = null" @click="openPhoto">
        <img :key="team.photos[active]" :src="team.thumbnails?.[active] || team.photos[active]" alt="" loading="lazy" draggable="false">
        <span aria-hidden="true" class="photo-zoom">⤢ <span>Enlarge</span></span>
      </button>
      <template v-if="team.photos.length > 1">
        <button type="button" class="gallery-arrow gallery-prev" aria-label="Previous photo" @click="move(-1)">‹</button>
        <button type="button" class="gallery-arrow gallery-next" aria-label="Next photo" @click="move(1)">›</button>
        <div class="gallery-count">
          <span :aria-live="canRotate ? 'off' : 'polite'"><span class="sr-only">Photo </span>{{ active + 1 }} / {{ team.photos.length }}</span>
        </div>
      </template>
    </div>
    <div v-else class="photo-placeholder"><span class="placeholder-icon" aria-hidden="true">✧</span><span>No photos yet</span></div>
    <div class="rating-row">
      <span class="rating-label">{{ rating ? `${rating} of 5 stars` : 'Your rating' }}</span>
      <div class="stars" role="group" :aria-label="`Rating for ${team.name}`">
        <button v-for="value in 5" :key="value" type="button" :aria-label="`${value} ${value === 1 ? 'star' : 'stars'} for ${team.name}`" :aria-pressed="rating === value" :disabled="disabled" :class="{ selected: value <= rating }" @click="$emit('rate', team.id, rating === value ? 0 : value)"><span aria-hidden="true">{{ value <= rating ? '★' : '☆' }}</span></button>
      </div>
    </div>
  </article>
</template>
