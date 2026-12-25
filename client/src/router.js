import { createRouter, createWebHistory } from 'vue-router';
import AdminLogin from './views/AdminLogin.vue';
import AdminDashboard from './views/AdminDashboard.vue';
import Ballot from './views/Ballot.vue';
import Projector from './views/Projector.vue';
import { useAuth } from './auth.js';

const router = createRouter({ history: createWebHistory(), routes: [
  { path: '/', component: Ballot },
  { path: '/vote', component: Ballot },
  { path: '/projector', component: Projector },
  { path: '/admin/login', component: AdminLogin },
  { path: '/admin', component: AdminDashboard, meta: { admin: true } },
  { path: '/:pathMatch(.*)*', redirect: '/' }
] });
router.beforeEach(async to => {
  if (!to.meta.admin) return;
  const auth = useAuth();
  if (!auth.token) return '/admin/login';
  try { await auth.request('/session'); }
  catch (error) { if (error.status === 401) return '/admin/login'; }
});
export default router;
