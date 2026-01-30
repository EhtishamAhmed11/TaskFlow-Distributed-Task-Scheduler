import axios from 'axios';

// Assuming server runs on 3000
const API_URL = 'http://localhost:3000/api/dashboard';

export const fetchStats = async () => {
    const response = await axios.get(`${API_URL}/stats`);
    return response.data;
};

export const fetchExecutions = async () => {
    const response = await axios.get(`${API_URL}/executions`);
    return response.data;
};
