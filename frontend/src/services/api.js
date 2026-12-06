import axios from 'axios';

const BASE = import.meta.env.BASE_URL || '/';
const api = axios.create({ baseURL: `${BASE}api`, timeout: 15000 });

api.interceptors.request.use(cfg=>{
  const t=localStorage.getItem('token');
  if(t) cfg.headers.Authorization=`Bearer ${t}`;
  return cfg;
});
api.interceptors.response.use(r=>r, err=>{
  if(err.response?.status===401){
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = `${BASE}login`;
  }
  return Promise.reject(err);
});

export const authAPI = {
  login: d  => api.post('/auth/login', d),
  getMe: () => api.get('/auth/me'),
};

export const usersAPI = {
  getAll:          ()        => api.get('/users'),
  create:          d         => api.post('/users', d),
  update:          (id,d)    => api.put(`/users/${id}`, d),
  updateBalance:   (id,bal)  => api.put(`/users/${id}/balance`, {balance:bal}),
  updateSortOrder: ids       => api.put('/users/sort-order', {orderedIds:ids}),
  changePassword:  (id,d)    => api.put(`/users/${id}/password`, d),
  deleteUser:      id        => api.delete(`/users/${id}`),
};

export const shiftsAPI = {
  getByWeek:    week        => api.get('/shifts', {params:{week}}),
  getByMonth:   (year,mon)  => api.get('/shifts/month', {params:{year,month:mon}}),
  create:       d           => api.post('/shifts', d),
  update:       (id,d)      => api.put(`/shifts/${id}`, d),
  delete:       id          => api.delete(`/shifts/${id}`),
  notifyAll:    payload     => api.post('/shifts/notify', typeof payload === 'string' ? { week: payload } : payload),
  copyWeek:     payload     => api.post('/shifts/copy-week', payload),
  hoursSummary: week        => api.get('/shifts/hours-summary', {params:{week}}),
};

export const leavesAPI = {
  getAll:       status      => api.get('/leaves', { params: status ? { status } : {} }),
  getByMonth:   (year,mon)  => api.get('/leaves/month', { params: { year, month: mon } }),
  create:       d           => api.post('/leaves', d),
  review:       (id,d)      => api.put(`/leaves/${id}/status`, d),
  delete:       id          => api.delete(`/leaves/${id}`),
};

export const swapsAPI = {
  getAll:        status        => api.get('/swaps', { params: status ? { status } : {} }),
  checkTarget:   (id, userId)  => api.get(`/swaps/${id}/check`, { params: { target_user_id: userId } }),
  getColleagues: ()            => api.get('/swaps/colleagues'),
  create:        d             => api.post('/swaps', d),
  review:        (id,d)        => api.put(`/swaps/${id}/status`, d),
  delete:        id            => api.delete(`/swaps/${id}`),
};

export const reportsAPI = {
  getPendingCount: ()           => api.get('/reports/pending-count'),
  getMonthly:      (year, mon)  => api.get('/reports/monthly', { params: { year, month: mon } }),
};

export const notificationsAPI = {
  getAll:      ()   => api.get('/notifications'),
  markRead:    id   => api.put(`/notifications/${id}/read`),
  markAllRead: ()   => api.put('/notifications/read-all'),
};

export const auditAPI = {
  getRecent: (limit = 100) => api.get('/audit', { params: { limit } }),
};

export const calendarAPI = {
  getToken:    () => api.get('/calendar/token'),
  rotateToken: () => api.post('/calendar/token/rotate'),
};

export const availabilityAPI = {
  getByMonth: (year, mon) => api.get('/availability/month', { params: { year, month: mon } }),
  upsert:     (data)      => api.put('/availability', data),
  remove:     (date)      => api.delete(`/availability/${date}`),
};

export default api;
