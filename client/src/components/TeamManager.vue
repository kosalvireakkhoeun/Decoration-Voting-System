<script>
import AdminActions from './AdminActions.vue';

export default {
  components: { AdminActions },
  props: { team: { type: Object, required: true }, busy: Boolean },
  emits: ['change', 'removed', 'auth-required'],
  data() { return { name: this.team.name, dragIndex: null, uploadHover: false }; },
  computed: {
    actions() {
      const { id, name, photos } = this.team;
      return [
        { path: `/teams/${id}/votes`, label: 'Remove votes', title: `Remove votes for ${name}?`, description: 'This permanently removes this team’s ratings. Other teams keep their ratings. Devices that rated only this team can vote again while voting is open.', kind: 'votes' },
        { path: `/teams/${id}/photos`, label: 'Remove images', title: `Remove all images for ${name}?`, description: 'This removes all photos for this team. It does not change any votes.', kind: 'photos', disabled: !photos.length }
      ];
    }
  },
  watch: { 'team.name'(name) { this.name = name; } },
  methods: {
    send(path, method, body) { this.$emit('change', { path, method, body }); },
    files(files) {
      if (!files.length) return;
      const body = new FormData();
      for (const file of files) body.append('photos', file);
      this.send(`/teams/${this.team.id}/photos`, 'POST', body);
    },
    pick(event) { this.files(event.target.files); event.target.value = ''; },
    dropFiles(event) { this.uploadHover = false; this.files(event.dataTransfer.files); },
    drag(event, index) { this.dragIndex = index; event.dataTransfer.setData('text/plain', String(index)); event.dataTransfer.effectAllowed = 'move'; },
    drop(index) { const origin = this.dragIndex; this.dragIndex = null; if (origin !== null) this.move(origin, index); },
    move(from, to) {
      if (from === to || to < 0 || to >= this.team.photos.length) return;
      const ids = this.team.photos.map(p => p.id);
      ids.splice(to, 0, ids.splice(from, 1)[0]);
      this.send(`/teams/${this.team.id}/photos/reorder`, 'PATCH', { orderedPhotoIds: ids });
    }
  }
};
</script>

<template>
  <section class="panel team-manager">
    <header class="admin-card-heading">
      <p class="eyebrow">TEAM {{ String(team.number).padStart(2, '0') }}</p>
      <AdminActions :label="`Actions for ${team.name}`" :actions="actions" :disabled="busy" @done="$emit('removed', $event.kind)" @auth-required="$emit('auth-required')" />
    </header>
    <form class="inline-form" @submit.prevent="send(`/teams/${team.id}`, 'PATCH', { name })">
      <input v-model.trim="name" required maxlength="80" :aria-label="`Team ${team.number} name`">
      <UButton type="submit" variant="outline" :disabled="!name || name === team.name">Rename</UButton>
    </form>
    <label class="drop-zone" :class="{ 'is-dragging': uploadHover }" @dragover.prevent="uploadHover = true" @dragleave="uploadHover = false" @drop.prevent="dropFiles">
      <input class="sr-only" type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" :aria-label="`Upload photos for ${team.name}`" @change="pick">
      <span>＋ Choose photos or drop them here</span><small>JPG, PNG, WebP, HEIC, HEIF · 10 MB each · 8 at a time</small>
    </label>
    <p v-if="!team.photos.length" class="muted">No photos yet.</p>
    <div v-else class="admin-photos">
      <div v-for="(photo, index) in team.photos" :key="photo.id" class="admin-photo" draggable="true" @dragstart="drag($event, index)" @dragend="dragIndex = null" @dragover.prevent @drop.prevent="drop(index)">
        <img :src="photo.thumbnailUrl" :alt="`${team.name} photo ${index + 1}`" loading="lazy" draggable="false">
        <div class="photo-actions">
          <button type="button" :disabled="index === 0" :aria-label="`Move photo ${index + 1} earlier`" @click="move(index, index - 1)">←</button>
          <button type="button" :disabled="index === team.photos.length - 1" :aria-label="`Move photo ${index + 1} later`" @click="move(index, index + 1)">→</button>
          <button type="button" :aria-label="`Delete photo ${index + 1}`" @click="send(`/photos/${photo.id}`, 'DELETE')">×</button>
        </div>
      </div>
    </div>
  </section>
</template>
