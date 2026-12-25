<script>
import { useAuth } from '../auth.js';
import TeamManager from '../components/TeamManager.vue';
import EventControls from '../components/EventControls.vue';

export default {
  components: { TeamManager, EventControls },
  data: () => ({ teams: [], loading: true, busy: false, error: '' }),
  async mounted() { await this.load(); },
  methods: {
    logout() { useAuth().logout(); this.$router.replace('/admin/login'); },
    handle(error) { this.error = error.message; if (error.status === 401) this.logout(); },
    async load() {
      this.loading = true; this.error = '';
      try { this.teams = await useAuth().request('/teams'); }
      catch (error) { this.handle(error); }
      finally { this.loading = false; }
    },
    async removed(kind) {
      if (kind === 'votes') await this.$refs.eventControls.refreshStats('Team votes removed.');
      else {
        this.error = '';
        try { this.teams = await useAuth().request('/teams'); }
        catch (error) { this.handle(error); }
      }
    },
    async change({ path, method, body }) {
      if (this.busy) return;
      this.busy = true; this.error = '';
      try { await useAuth().request(path, { method, body }); this.teams = await useAuth().request('/teams'); }
      catch (error) { this.handle(error); }
      finally { this.busy = false; }
    }
  }
};
</script>

<template>
  <main class="admin-page content-width">
    <header class="admin-header"><div><p class="eyebrow">DECEMBER 25 · DAY 1</p><h1>Event dashboard</h1></div><UButton variant="outline" @click="logout">Sign out</UButton></header>
    <EventControls ref="eventControls" @auth-required="logout" />
    <p v-if="error" class="error" role="alert">{{ error }} <button v-if="!teams.length" class="text-link" @click="load">Retry</button></p>
    <p v-if="loading" role="status">Loading teams…</p>
    <section v-else-if="teams.length" aria-label="Team photo management">
      <h2>Team photos</h2>
      <p v-if="busy" role="status">Saving changes…</p>
      <fieldset class="admin-teams" :disabled="busy">
        <TeamManager v-for="team in teams" :key="team.id" :team="team" :busy="busy" @change="change" @removed="removed" @auth-required="logout" />
      </fieldset>
    </section>
  </main>
</template>
