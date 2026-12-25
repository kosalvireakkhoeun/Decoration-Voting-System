<script>
export default {
  props: { team: { type: Object, required: true }, rating: Number, disabled: Boolean },
  emits: ['rate', 'zoom'],
  data: () => ({ active: 0 }),
  watch: { 'team.photos'(photos) { this.active = Math.min(this.active, Math.max(0, photos.length - 1)); } },
  methods: { move(step) { const size = this.team.photos.length; this.active = (this.active + step + size) % size; } }
};
</script>

<template>
  <article class="team-card" :aria-labelledby="`team-${team.id}`">
    <header class="team-card-head"><span class="team-number">{{ String(team.number).padStart(2, '0') }}</span><h3 :id="`team-${team.id}`">{{ team.name }}</h3></header>
    <div v-if="team.photos.length" class="team-photo">
      <button class="photo-open" :aria-label="`Enlarge ${team.name} photo ${active + 1}`" @click="$emit('zoom', { photos: team.photos, name: team.name, active })">
        <img :src="team.thumbnails?.[active] || team.photos[active]" :alt="`${team.name} decorations, photo ${active + 1}`" loading="lazy"><span aria-hidden="true" class="photo-zoom">⤢</span>
      </button>
      <div v-if="team.photos.length > 1" class="carousel-controls">
        <button aria-label="Previous photo" @click="move(-1)">‹</button><span>{{ active + 1 }} / {{ team.photos.length }}</span><button aria-label="Next photo" @click="move(1)">›</button>
      </div>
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
