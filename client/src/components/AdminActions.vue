<script>
import { useAuth } from '../auth.js';

export default {
  props: { label: { type: String, required: true }, actions: { type: Array, required: true }, dots: { type: Number, default: 3 }, disabled: Boolean },
  emits: ['done', 'auth-required'],
  data: () => ({ selected: null, pending: false, error: '' }),
  methods: {
    choose(action) {
      this.$refs.menu.open = false;
      this.$refs.trigger.focus();
      this.error = '';
      this.selected = action;
      this.$nextTick(() => this.$refs.confirmation.showModal());
    },
    async confirm() {
      if (this.pending || this.disabled || !this.selected) return;
      const action = this.selected;
      this.pending = true; this.error = '';
      try {
        await useAuth().request(action.path, { method: 'DELETE' });
        this.$refs.confirmation.close();
        this.$emit('done', action);
      } catch (error) {
        this.error = error.message;
        if (error.status === 401) this.$emit('auth-required');
      } finally { this.pending = false; }
    }
  }
};
</script>

<template>
  <details ref="menu" class="admin-actions" @focusout="!$event.currentTarget.contains($event.relatedTarget) && ($refs.menu.open = false)" @keydown.escape.stop=" $refs.menu.open = false; $refs.trigger.focus()">
    <summary ref="trigger" :aria-label="label"><span v-for="dot in dots" :key="dot" aria-hidden="true"></span></summary>
    <div class="admin-action-options">
      <button v-for="action in actions" :key="action.path" type="button" :disabled="disabled || pending || action.disabled" @click="choose(action)">{{ action.label }}</button>
    </div>
  </details>
  <dialog ref="confirmation" class="modal-card" :aria-label="selected?.title" @cancel="pending && $event.preventDefault()">
    <h2>{{ selected?.title }}</h2>
    <p>{{ selected?.description }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="dialog-actions">
      <UButton type="button" variant="outline" autofocus :disabled="pending" @click="$refs.confirmation.close()">Cancel</UButton>
      <UButton type="button" color="error" :loading="pending" :disabled="pending || disabled" @click="confirm">{{ selected?.label }}</UButton>
    </div>
  </dialog>
</template>
