<script>
import { api } from '../api.js';
import { alreadyVoted, clearVote, deviceToken, recordVote } from '../device.js';
import TeamBallot from '../components/TeamBallot.vue';
import CountdownTimer from '../components/CountdownTimer.vue';
import { subscribe } from '../live.js';

export default {
  components: { TeamBallot, CountdownTimer },
  data: () => ({ event: null, loading: true, waking: false, error: '', submitError: '', selections: {}, token: '', submitted: false, duplicate: false, sending: false, voteStatusRequest: null, zoom: null, stop: null }),
  computed: {
    open() { return Boolean(this.event?.votingOpen); },
    ratings() { return Object.entries(this.selections).filter(([, rating]) => rating).map(([teamId, rating]) => ({ teamId: Number(teamId), rating })); }
  },
  mounted() {
    this.token = deviceToken(); this.submitted = alreadyVoted(this.token);
    this.connect();
  },
  beforeUnmount() { this.stop?.(); this.voteStatusRequest?.abort(); },
  methods: {
    connect() {
      this.stop?.(); this.loading = true; this.error = ''; this.waking = false;
      this.stop = subscribe({ settings: this.applyEvent, waking: value => { this.waking = value; }, error: error => { this.error = error.message; this.loading = false; } });
    },
    async load() {
      this.loading = true; this.error = '';
      try { this.applyEvent(await api('/public/event')); }
      catch (error) { this.error = error.message; }
      finally { this.loading = false; }
    },
    applyEvent(event) {
      if (this.event && event.serverTime < this.event.serverTime) return;
      this.event = event; this.error = ''; this.loading = false;
      if (!event.votingOpen) this.$refs.confirmDialog?.close();
      if (this.submitted && !this.sending) void this.checkVoteStatus();
    },
    async checkVoteStatus() {
      this.voteStatusRequest?.abort();
      const request = new AbortController();
      this.voteStatusRequest = request;
      try {
        const { submitted } = await api('/public/votes/status', { method: 'POST', body: { deviceToken: this.token }, signal: request.signal });
        if (!request.signal.aborted && !submitted) {
          clearVote(); this.submitted = false; this.duplicate = false; this.selections = {};
        }
      } catch { /* Keep the local receipt until the server confirms removal. */ }
      finally { if (this.voteStatusRequest === request) this.voteStatusRequest = null; }
    },
    select(teamId, rating) { this.selections[teamId] = rating; },
    expire() { if (this.event) this.event = { ...this.event, votingOpen: false, state: 'closed' }; this.$refs.confirmDialog?.close(); },
    showZoom(zoom) { this.zoom = zoom; this.$refs.photoDialog.showModal(); },
    moveZoom(step) { this.zoom.active = (this.zoom.active + step + this.zoom.photos.length) % this.zoom.photos.length; },
    async submit() {
      if (!this.open || !this.ratings.length || this.sending) return;
      this.sending = true; this.submitError = '';
      try {
        await api('/public/votes', { method: 'POST', body: { deviceToken: this.token, ratings: this.ratings } });
        this.submitted = true; recordVote(this.token);
      } catch (error) {
        if (error.code === 'ALREADY_VOTED') { this.duplicate = true; this.submitted = true; recordVote(this.token); }
        else { this.submitError = error.message; if (error.code === 'VOTING_CLOSED') await this.load(); }
      } finally {
        this.sending = false; this.$refs.confirmDialog?.close();
        if (this.submitted) void this.checkVoteStatus();
      }
    }
  }
};
</script>

<template>
  <div class="ballot-page">
    <header class="event-header"><div class="content-width event-header-inner">
      <div class="event-brand"><img class="event-logo" src="../favicons/favicon.png"/> <div><p class="eyebrow">DECEMBER 25 · DAY 1</p><strong>{{ event?.title || 'Decoration Voting' }}</strong></div></div>
      <div v-if="event" class="event-time"><span class="status-tag" :class="{ active: open }">{{ open ? 'Voting open' : event.state === 'not-started' ? 'Not started' : 'Voting closed' }}</span><CountdownTimer :deadline="event.deadline" :server-time="event.serverTime" :active="open" @expired="expire" /></div>
    </div></header>
    <main class="content-width ballot-content">
      <section v-if="submitted" class="panel state-card"><span class="success-mark" aria-hidden="true">✓</span><h1>{{ duplicate ? 'Already voted' : 'Thank you for voting!' }}</h1><p>Your vote has been recorded. No further action is needed.</p></section>
      <p v-else-if="loading && !event" class="panel state-card" role="status">{{ waking ? 'Waking up the server, please wait…' : 'Loading the event…' }}</p>
      <div v-else-if="!event" class="panel state-card" role="alert"><p>{{ error }}</p><UButton @click="connect">Retry</UButton></div>
      <template v-else>
        <section class="ballot-hero">
          <span class="hero-sparkle" aria-hidden="true">✦</span><p class="eyebrow">THE DECORATION SHOWCASE</p>
          <h1>Rate the decorations</h1>
          <p>Give any team 1–5 stars. Skip the teams you don’t want to rate, then submit your ballot once.</p>
        </section>
        <div v-if="!open" class="notice" role="status"><strong>{{ event.state === 'not-started' ? 'Voting hasn’t started yet.' : 'Voting is closed.' }}</strong> You can still browse the decorations.</div>
        <section class="team-section" aria-label="Team entries">
          <header class="section-heading"><h2>Team entries</h2><span>{{ event.teams.length }} teams</span></header>
          <div class="team-grid"><TeamBallot v-for="team in event.teams" :key="team.id" :team="team" :rating="selections[team.id] || 0" :disabled="!open || sending" @rate="select" @zoom="showZoom" /></div>
        </section>
      </template>
      <footer class="site-footer"><span>December 25 · Day 1</span><RouterLink to="/admin">Admin sign in</RouterLink></footer>
    </main>
    <div v-if="open && !submitted" class="submit-bar"><div class="content-width submit-inner">
      <div><p v-if="submitError" class="error" role="alert">{{ submitError }}</p><strong>{{ ratings.length }} of {{ event.teams.length }} teams rated</strong><small>One ballot per device</small></div>
      <UButton size="lg" :disabled="!ratings.length || sending" @click="$refs.confirmDialog.showModal()" class="text-white">{{ submitError ? 'Retry vote' : 'Submit vote' }}</UButton>
    </div></div>
    <dialog ref="confirmDialog" class="modal-card" aria-labelledby="confirm-title">
      <h2 id="confirm-title">Submit your vote?</h2><p>You rated {{ ratings.length }} {{ ratings.length === 1 ? 'team' : 'teams' }}. You can’t change your ballot after submitting.</p>
      <div class="dialog-actions"><UButton variant="outline" :disabled="sending" @click="$refs.confirmDialog.close()">Keep editing</UButton><UButton :loading="sending" class="text-white" :disabled="!open" @click="submit">Confirm vote</UButton></div>
    </dialog>
    <dialog ref="photoDialog" class="photo-dialog" aria-label="Decoration photo" @close="zoom = null" @keydown.left.prevent="zoom && moveZoom(-1)" @keydown.right.prevent="zoom && moveZoom(1)">
      <template v-if="zoom"><header><strong>{{ zoom.name }}</strong><button aria-label="Close photo" @click="$refs.photoDialog.close()">×</button></header><img :src="zoom.photos[zoom.active]" :alt="`${zoom.name} decorations, photo ${zoom.active + 1}`"><div v-if="zoom.photos.length > 1" class="carousel-controls"><button aria-label="Previous photo" @click="moveZoom(-1)">‹</button><span>{{ zoom.active + 1 }} / {{ zoom.photos.length }}</span><button aria-label="Next photo" @click="moveZoom(1)">›</button></div></template>
    </dialog>
  </div>
</template>
