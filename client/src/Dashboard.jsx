
import React, { useEffect, useState } from 'react';
import { fetchStats, fetchExecutions } from './api';
import {
    LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
    BarChart, Bar
} from 'recharts';
import { Activity, CheckCircle, XCircle, Clock, Zap } from 'lucide-react';

const Dashboard = () => {
    const [stats, setStats] = useState(null);
    const [executions, setExecutions] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const loadData = async () => {
            try {
                const [statsData, executionsData] = await Promise.all([
                    fetchStats(),
                    fetchExecutions()
                ]);
                setStats(statsData);
                setExecutions(executionsData);
            } catch (error) {
                console.error("Failed to load dashboard data", error);
            } finally {
                setLoading(false);
            }
        };

        loadData();
        const interval = setInterval(loadData, 1000); // Poll every 1 second
        return () => clearInterval(interval);
    }, []);

    if (loading) return <div className="p-8 text-center">Loading Dashboard...</div>;
    if (!stats) return <div className="p-8 text-center text-red-500">Error loading data</div>;

    const { overview, performance } = stats;

    return (
        <div className="p-6 max-w-7xl mx-auto space-y-6">
            <header className="mb-8">
                <h1 className="text-3xl font-bold text-gray-900">TaskFlow Dashboard</h1>
                <p className="text-gray-500">Real-time distributed task scheduler monitoring</p>
            </header>

            {/* KPIs */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                    title="Success Rate"
                    value={`${performance.successRate}%`}
                    icon={<CheckCircle className="text-green-500" />}
                    subtext={`${overview.completed} / ${overview.totalJobs} jobs`}
                />
                <StatCard
                    title="Avg Latency"
                    value={`${performance.avgLatencyMs} ms`}
                    icon={<Clock className="text-blue-500" />}
                    subtext="End-to-end execution time"
                />
                <StatCard
                    title="Sub-second Jobs"
                    value={performance.subSecondExecutions}
                    icon={<Zap className="text-yellow-500" />}
                    subtext="Completed in < 1s"
                />
                <StatCard
                    title="Total Executions"
                    value={performance.totalExecutions}
                    icon={<Activity className="text-purple-500" />}
                    subtext="All time attempts"
                />
            </div>

            {/* Recent Executions Chart */}
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                <h2 className="text-xl font-semibold mb-4">Latency Trend (Last 50 Jobs)</h2>
                <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={executions.slice().reverse()}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="started_at" tick={false} />
                            <YAxis label={{ value: 'ms', angle: -90, position: 'insideLeft' }} />
                            <Tooltip />
                            <Line type="monotone" dataKey="duration_ms" stroke="#8884d8" name="Duration (ms)" dot={false} />
                        </LineChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* Recent Jobs Table */}
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <h2 className="text-xl font-semibold mb-4">Recent Executions</h2>
                <div className="overflow-x-auto">
                    <table className="min-w-full text-left text-sm">
                        <thead className="bg-gray-50 text-gray-600 font-medium border-b">
                            <tr>
                                <th className="py-3 px-4">Job Name</th>
                                <th className="py-3 px-4">Status</th>
                                <th className="py-3 px-4">Duration</th>
                                <th className="py-3 px-4">Response</th>
                                <th className="py-3 px-4">Time</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {executions.map(exec => (
                                <tr key={exec.id} className="hover:bg-gray-50">
                                    <td className="py-3 px-4 font-medium">{exec.name}</td>
                                    <td className="py-3 px-4">
                                        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${exec.status === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                                            }`}>
                                            {exec.status}
                                        </span>
                                    </td>
                                    <td className="py-3 px-4">{Math.round(exec.duration_ms)} ms</td>
                                    <td className="py-3 px-4 font-mono text-xs">{exec.response_code}</td>
                                    <td className="py-3 px-4 text-gray-500">{new Date(exec.started_at).toLocaleString()}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

const StatCard = ({ title, value, icon, subtext }) => (
    <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex flex-col justify-between">
        <div className="flex items-center justify-between mb-2">
            <span className="text-gray-500 font-medium">{title}</span>
            {icon}
        </div>
        <div className="text-3xl font-bold text-gray-900">{value}</div>
        {subtext && <div className="text-xs text-gray-400 mt-1">{subtext}</div>}
    </div>
);

export default Dashboard;
