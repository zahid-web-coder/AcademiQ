'use client';

import { useState, useEffect } from 'react';
import Navbar from '@/components/Navbar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Brain, User, TrendingUp, BarChart3, BookOpen, MessageSquare } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, PieChart, Pie, Cell, AreaChart, Area } from 'recharts';
import { callBackend } from '@/lib/backendAPI';
import { useRouter } from 'next/navigation';

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#82CA9D'];

export default function Analytics() {
  const [user, setUser] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('token');
    const userData = localStorage.getItem('user');
    if (!token || !userData) {
      router.push('/auth/signin');
      return;
    }
    const parsedUser = JSON.parse(userData);
    setUser(parsedUser);
    fetchAnalytics();
  }, [router]);

  const fetchAnalytics = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await callBackend('/analytics/overview', 'GET');
      if (data && data.ok !== false) {
        setAnalytics(data);
      } else {
        setError('Failed to load analytics data');
      }
    } catch (error) {
      console.error('Error fetching analytics:', error);
      setError('Failed to load analytics data');
    } finally {
      setLoading(false);
    }
  };

  // Transform backend data to match expected format
  const transformAnalyticsData = (data) => {
    if (!data) return null;
    
    return {
      totalFaculty: data.totalFaculty || 0,
      totalPublications: data.totalPublications || 0,
      totalFeedback: data.totalFeedback || 0,
      perDepartment: data.perDepartment || [],
      sentimentBreakdown: data.sentimentBreakdown || null,
      citationsTrend: data.citationsTrend || [],
      // Transform for charts
      publicationTrends: data.citationsTrend?.map(item => ({
        year: item.label || item.year || '',
        count: item.value || item.count || 0,
        citations: item.citations || 0
      })) || [],
      departmentStats: data.perDepartment?.map(item => ({
        department: item.department || '',
        publications: item.count || 0
      })) || [],
      monthlyTrends: data.citationsTrend?.slice(-12).map(item => ({
        month: item.label || '',
        publications: item.value || 0,
        citations: item.citations || 0
      })) || [],
      researchAreas: data.perDepartment?.map(item => ({
        area: item.department || '',
        count: item.count || 0
      })) || [],
      topAuthors: [] // Will be populated from rankings if needed
    };
  };

  const transformedData = transformAnalyticsData(analytics);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="container mx-auto px-4 py-8 flex items-center justify-center h-64">
          <div className="text-center">
            <Brain className="h-12 w-12 text-blue-600 animate-pulse mx-auto mb-4" />
            <p className="text-gray-600">Loading analytics...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error || !transformedData) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="container mx-auto px-4 py-8">
          <div className="text-center py-12">
            <BarChart3 className="h-16 w-16 text-gray-300 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-gray-900 mb-2">No analytics data available</h3>
            <p className="text-gray-600">{error || 'Start adding publications to see analytics.'}</p>
          </div>
        </div>
      </div>
    );
  }

  // Calculate totals
  const totalPublications = transformedData.totalPublications;
  const totalCitations = transformedData.citationsTrend?.reduce((sum, item) => sum + (item.citations || item.value || 0), 0) || 0;

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Analytics Dashboard</h1>
          <p className="text-gray-600">Comprehensive insights into research performance and trends</p>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Faculty</CardTitle>
              <User className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{transformedData.totalFaculty}</div>
              <p className="text-xs text-muted-foreground">Active researchers</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Publications</CardTitle>
              <BookOpen className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{totalPublications}</div>
              <p className="text-xs text-muted-foreground">Research papers</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Feedback</CardTitle>
              <MessageSquare className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{transformedData.totalFeedback}</div>
              <p className="text-xs text-muted-foreground">User feedback entries</p>
            </CardContent>
          </Card>
        </div>

        {/* Charts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
          {/* Publications per Department */}
          {transformedData.departmentStats.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Publications per Department</CardTitle>
                <CardDescription>Research output by department</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={transformedData.departmentStats}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="department" angle={-45} textAnchor="end" height={100} />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="publications" fill="#82ca9d" name="Publications" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}

          {/* Sentiment Breakdown */}
          {transformedData.sentimentBreakdown && (() => {
            const s = transformedData.sentimentBreakdown?.counts || {};
            const positive = s.positive || 0;
            const negative = s.negative || 0;
            const neutral = s.neutral || 0;
            const totalSentiment = positive + negative + neutral;

            const sentimentData = [
              { name: 'Positive', value: positive },
              { name: 'Neutral', value: neutral },
              { name: 'Negative', value: negative },
            ];

            return (
              <Card>
                <CardHeader>
                  <CardTitle>Sentiment Breakdown</CardTitle>
                  <CardDescription>Feedback sentiment distribution</CardDescription>
                </CardHeader>
                <CardContent>
                  {totalSentiment === 0 ? (
                    <div className="flex items-center justify-center h-[300px]">
                      <div className="text-center">
                        <MessageSquare className="h-12 w-12 text-gray-300 mx-auto mb-2" />
                        <p className="text-gray-500">No feedback yet</p>
                      </div>
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height={300}>
                      <PieChart>
                        <Pie
                          data={sentimentData}
                          cx="50%"
                          cy="50%"
                          labelLine={false}
                          label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                          outerRadius={80}
                          fill="#8884d8"
                          dataKey="value"
                        >
                          <Cell fill="#00C49F" />
                          <Cell fill="#FFBB28" />
                          <Cell fill="#FF8042" />
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            );
          })()}

          {/* Citations Trend */}
          {transformedData.citationsTrend && transformedData.citationsTrend.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Citations Trend</CardTitle>
                <CardDescription>Citation trends over time</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={transformedData.citationsTrend}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="label" />
                    <YAxis />
                    <Tooltip />
                    <Line type="monotone" dataKey="value" stroke="#8884d8" strokeWidth={2} name="Citations" />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}