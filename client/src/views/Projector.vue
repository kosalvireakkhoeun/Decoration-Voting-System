<script>
import CountdownTimer from '../components/CountdownTimer.vue';
import { subscribe } from '../live.js';

export default {
  components: { CountdownTimer },
  data: () => ({ event: null, stats: null, connection: 'connecting', waking: false, error: '', stop: null }),
  computed: {
    final() { return this.event?.state === 'closed'; },
    rows() { return !this.stats ? [] : this.final ? this.stats.leaderboard.filter(r => r.rank <= 3 && r.ratingCount > 0) : this.stats.leaderboard; },
    top() { return this.stats?.leaderboard[0]?.totalScore || 0; },
    heading() { return this.final ? 'Final results' : 'Live leaderboard'; },
    caption() { return { live: 'Live connection', polling: 'Updating every 5s', reconnecting: 'Reconnecting…', offline: 'Connection lost · retrying', connecting: 'Connecting…' }[this.connection]; }
  },
  mounted() { this.connect(); },
  beforeUnmount() { this.stop?.(); },
  methods: {
    connect() {
      this.stop?.(); this.error = '';
      this.stop = subscribe({ settings: event => { this.event = event; this.error = ''; }, leaderboard: stats => { this.stats = stats; }, status: s => { this.connection = s; }, error: e => { this.error = e.message; }, waking: value => { this.waking = value; } });
    },
    expire() { this.event = { ...this.event, votingOpen: false, state: 'closed' }; },
    percent(score) { return this.top ? `${score / this.top * 100}%` : '0%'; }
  }
};
</script>

<template>
  <main class="projector">
    <header class="projector-header">
      <div><p class="eyebrow">✦ DECEMBER 25 · DAY 1</p><h1>{{ heading }}</h1><p class="projector-title">{{ event?.title || 'Decoration Voting' }}<template v-if="final"> · Top 3</template></p></div>
      <div class="projector-meter"><span class="eyebrow">{{ final ? 'VOTING CLOSED' : event?.state === 'not-started' ? 'NOT STARTED' : 'TIME REMAINING' }}</span><CountdownTimer :deadline="event?.deadline" :server-time="event?.serverTime" :active="event?.votingOpen" @expired="expire" /></div>
    </header>
    <div class="projector-labels"><span>RANK</span><span>TEAM</span><span>SCORE</span></div>
    <p v-if="!stats" class="projector-message" role="status">{{ error || (waking ? 'Waking up the server, please wait…' : 'Loading standings…') }} <button v-if="error" class="underline" @click="connect">Retry</button></p>
    <p v-else-if="!rows.length" class="projector-message">No votes were submitted.</p>
    <TransitionGroup name="rank" tag="ol" class="projector-list" aria-label="Team standings">
      <li v-for="row in rows" :key="row.teamId" class="rank-row" :class="row.ratingCount ? `place-${row.rank}` : ''" :style="{ '--score-width': percent(row.totalScore) }">
        <span class="place">{{ row.rank }}</span><strong>{{ row.name }}</strong><b>{{ row.totalScore.toLocaleString() }}</b><div class="rank-track" aria-hidden="true"><i /></div>
      </li>
    </TransitionGroup>
    <footer class="projector-footer"><span><strong>{{ (stats?.totalSubmissions ?? 0).toLocaleString() }}</strong> {{ stats?.totalSubmissions === 1 ? 'ballot' : 'ballots' }} submitted</span><span role="status" :class="{ 'is-live': connection === 'live' }">● {{ caption }}</span></footer>
  </main>
</template>
