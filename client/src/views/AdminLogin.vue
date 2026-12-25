<script>
import { useAuth } from '../auth.js';
export default {
  data: () => ({ username: '', password: '', busy: false, error: '' }),
  methods: {
    async submit() {
      this.busy = true; this.error = '';
      try { await useAuth().login(this.username, this.password); await this.$router.replace('/admin'); }
      catch (error) { this.error = error.message; }
      finally { this.busy = false; }
    }
  }
};
</script>

<template>
  <main class="login-page">
    <RouterLink to="/" class="text-link">← Back to voting</RouterLink>
    <form class="panel login-card" @submit.prevent="submit">
      <p class="eyebrow">DECEMBER 25 · DAY 1</p>
      <h1>Admin sign in</h1>
      <p>Manage teams, voting, and the live event.</p>
      <label>Username<input v-model.trim="username" autocomplete="username" required></label>
      <label>Password<input v-model="password" type="password" autocomplete="current-password" required></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <UButton type="submit" :loading="busy" size="lg" block>Sign in</UButton>
    </form>
  </main>
</template>
