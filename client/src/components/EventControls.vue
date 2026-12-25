<script>
import { useAuth } from '../auth.js';
import { subscribe } from '../live.js';
import CountdownTimer from './CountdownTimer.vue';
import AdminActions from './AdminActions.vue';

const localDate = deadline => deadline ? new Date(Date.parse(deadline) + 7 * 3600_000).toISOString().slice(0, 16) : '';
const previewVoteUrl = import.meta.env.VITE_PREVIEW_VOTE_URL?.trim();
const resetAction = {
  path: '/votes', label: 'Remove all votes', title: 'Remove all votes?',
  description: 'This permanently deletes every ballot and resets all team scores. Devices can vote again while voting is open.'
};
export default {
  components: { CountdownTimer, AdminActions },
  emits: ['auth-required'],
  data: () => ({ settings: null, title: '', deadline: '', share: null, stats: null, error: '', success: '', loading: false, saving: false, stop: null, connection: 'connecting', resetAction }),
  computed: {
    copyVoteUrl() { return previewVoteUrl || this.share?.publicUrl || ''; }
  },
  mounted() {
    this.load();
    this.stop = subscribe({
      settings: event => { if (this.settings && event.serverTime >= this.settings.serverTime) this.settings = { ...this.settings, ...event }; },
      leaderboard: stats => { this.stats = stats; }, status: status => { this.connection = status; }
    });
  },
  beforeUnmount() { this.stop?.(); },
  methods: {
    handle(error) { this.error = error.message; if (error.status === 401) this.$emit('auth-required'); },
    async refreshStats(message) {
      this.error = ''; this.success = message;
      try { this.stats = await useAuth().request('/stats'); }
      catch (error) { this.handle(error); }
    },
    setSettings(settings) { this.settings = settings; this.title = settings.title; this.deadline = localDate(settings.deadline); },
    async load() {
      this.loading = true; this.error = '';
      try {
        const auth = useAuth();
        const [settings, share, stats] = await Promise.all([auth.request('/settings'), auth.request('/share'), auth.request('/stats')]);
        this.setSettings(settings); this.share = share; this.stats ??= stats;
      } catch (error) { this.handle(error); }
      finally { this.loading = false; }
    },
    async save(body) {
      this.saving = true; this.error = ''; this.success = '';
      try { this.setSettings(await useAuth().request('/settings', { method: 'PATCH', body })); this.success = 'Event settings saved.'; }
      catch (error) { this.handle(error); }
      finally { this.saving = false; }
    },
    saveFields() {
      if (this.deadline === localDate(this.settings.deadline)) return this.save({ title: this.title });
      return this.save({ title: this.title, votingDeadline: this.deadline ? new Date(`${this.deadline}:00+07:00`).toISOString() : null });
    },
    async copy() {
      this.success = ''; this.error = '';
      try { await navigator.clipboard.writeText(this.copyVoteUrl); this.success = 'Voting link copied.'; }
      catch { this.$refs.shareLink.select(); this.error = 'Copy the selected link manually.'; }
    }
  }
};
</script>

<template>
  <section aria-label="Event controls">
    <p v-if="error" class="error" role="alert">{{ error }} <button v-if="!settings" class="text-link" @click="load">Retry</button></p>
    <p v-if="success" class="notice" role="status">{{ success }}</p>
    <p v-if="loading" role="status">Loading event controls…</p>
    <div class="control-grid">
      <section v-if="settings" class="panel control-card">
        <p class="eyebrow">EVENT SETTINGS</p><h2>Voting controls</h2>
        <div class="control-status"><span class="status-tag" :class="{ active: settings.votingOpen }">{{ settings.votingOpen ? 'Voting open' : settings.state === 'not-started' ? 'Not started' : 'Voting closed' }}</span>
          <UButton :color="settings.votingEnabled ? 'error' : 'primary'" class="text-white" :loading="saving" @click="save({ votingOpen: !settings.votingEnabled })">{{ settings.votingEnabled ? 'Lock voting' : 'Open voting' }}</UButton>
        </div>
        <CountdownTimer v-if="settings.deadline" :deadline="settings.deadline" :server-time="settings.serverTime" :active="settings.votingOpen" @expired="settings = { ...settings, votingOpen: false, state: 'closed' }" />
        <p v-if="settings.votingEnabled && !settings.votingOpen" class="muted">Voting ended automatically. A future deadline will reopen it unless you lock voting first.</p>
        <form class="settings-form" @submit.prevent="saveFields">
          <label>Event title<input v-model.trim="title" maxlength="120" required></label>
          <label>Deadline (Asia/Phnom_Penh)<input v-model="deadline" type="datetime-local"></label>
          <UButton type="submit" variant="outline" :loading="saving">Save settings</UButton>
        </form>
      </section>
      <section v-if="share" class="panel control-card">
        <p class="eyebrow">INVITE ATTENDEES</p><h2>Share voting</h2>
        <img class="qr-code" :src="share.qrDataUrl" alt="QR code for the voting page" width="144" height="144">
        <div class="inline-form"><input ref="shareLink" :value="copyVoteUrl" aria-label="Voting link to copy" readonly><UButton variant="outline" @click="copy">Copy</UButton></div>
        <div class="share-actions"><UButton :href="share.qrDataUrl" download="decoration-voting-qr.png" variant="outline">Download PNG</UButton><UButton to="/projector" target="_blank" rel="noopener" class="text-white">Open projector ↗</UButton></div>
      </section>
      <section v-if="stats" class="panel control-card stats-card">
        <header class="admin-card-heading">
          <div><p class="eyebrow">{{ connection === 'live' ? 'LIVE STANDINGS' : 'STANDINGS · ' + (connection === 'polling' ? 'POLLING' : 'RECONNECTING') }}</p><h2>{{ stats.totalSubmissions }} {{ stats.totalSubmissions === 1 ? 'ballot' : 'ballots' }} submitted</h2></div>
          <AdminActions label="Standings actions" :actions="[resetAction]" @done="refreshStats('All votes removed.')" @auth-required="$emit('auth-required')" />
        </header>
        <ol><li v-for="row in stats.leaderboard" :key="row.teamId"><span>{{ row.rank }}. {{ row.name }}</span><strong>{{ row.totalScore }}</strong></li></ol>
      </section>
    </div>
  </section>
</template>
