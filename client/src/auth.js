import { defineStore } from 'pinia';
import { api } from './api.js';

export const useAuth = defineStore('auth', {
  state: () => ({ token: sessionStorage.getItem('decoration-admin') || '' }),
  actions: {
    async login(username, password) {
      const result = await api('/admin/login', { method: 'POST', body: { username, password } });
      this.token = result.token;
      sessionStorage.setItem('decoration-admin', this.token);
    },
    logout() { this.token = ''; sessionStorage.removeItem('decoration-admin'); },
    async request(path, options) {
      try { return await api(`/admin${path}`, { ...options, token: this.token }); }
      catch (error) { if (error.status === 401) this.logout(); throw error; }
    }
  }
});
