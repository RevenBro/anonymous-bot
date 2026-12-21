import axios from "axios";
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL + "/admin",
  withCredentials: true,
  timeout: 15000,
});
api.interceptors.response.use(
  (res) => res.data,
  (e) => {
    const status = e.response?.status;
    if (status === 401 && e.config.url !== "/login")
      window.dispatchEvent(new Event("expired"));
    throw Error(
      status === 429
        ? "Too many attempts. Please wait."
        : e.response?.data?.error || "Could not reach the API. Try again.",
    );
  },
);
