'use client';

import React, { useState, useEffect } from 'react';
import Navbar from '@/components/Navbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { MessageSquare, Star, Trash2, User, ThumbsUp, ThumbsDown, Minus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { callBackend } from '@/lib/backendAPI';

export default function FeedbackPage() {
  const [user, setUser] = useState(null);
  const [feedbackList, setFeedbackList] = useState([]);
  const [facultyList, setFacultyList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const router = useRouter();

  const [formData, setFormData] = useState({
    name: '',
    rating: '',
    message: '',
    faculty_id: 'none',
    publication_id: ''
  });

  useEffect(() => {
    const token = localStorage.getItem('token');
    const userData = localStorage.getItem('user');
    if (!token || !userData) {
      router.push('/auth/signin');
      return;
    }
    const parsedUser = JSON.parse(userData);
    setUser(parsedUser);
    setFormData(prev => ({ ...prev, name: parsedUser.name || '' }));
    fetchFeedback();
    fetchFaculty();
  }, [router]);

  const fetchFeedback = async () => {
    try {
      setLoading(true);
      const data = await callBackend('/feedback', 'GET');
      const list = Array.isArray(data) ? data : (data.feedback || data.items || []);
      setFeedbackList(list || []);
    } catch (err) {
      console.error('Error fetching feedback:', err);
      setError('Failed to load feedback');
    } finally {
      setLoading(false);
    }
  };

  const fetchFaculty = async () => {
    try {
      const data = await callBackend('/faculty', 'GET');
      const list = Array.isArray(data) ? data : (data.faculty || data.items || []);
      setFacultyList(list || []);
    } catch (err) {
      console.error('Error fetching faculty:', err);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.message || !formData.rating) {
      setError('Please provide a message and rating');
      return;
    }

    setSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const ratingNumber = parseInt(formData.rating);
      if (!ratingNumber || ratingNumber < 1 || ratingNumber > 5) {
        setError('Please select a valid rating between 1 and 5');
        return;
      }

      const payload = {
        userName: formData.name || user?.name || 'Anonymous',
        rating: ratingNumber,
        message: formData.message,
        ...(formData.faculty_id && formData.faculty_id !== 'none' && { faculty_id: formData.faculty_id }),
        ...(formData.publication_id && { publication_id: formData.publication_id })
      };

      await callBackend('/feedback', 'POST', payload);
      setSuccess('Feedback submitted successfully!');
      setFormData({
        name: user?.name || '',
        rating: '',
        message: '',
        faculty_id: 'none',
        publication_id: ''
      });
      fetchFeedback();
    } catch (err) {
      setError(err.message || 'Failed to submit feedback');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (feedbackId) => {
    if (!confirm('Are you sure you want to delete this feedback?')) return;

    setDeletingId(feedbackId);
    try {
      await callBackend(`/feedback/${feedbackId}`, 'DELETE');
      setSuccess('Feedback deleted successfully');
      fetchFeedback();
    } catch (err) {
      setError(err.message || 'Failed to delete feedback');
    } finally {
      setDeletingId(null);
    }
  };

  const getSentimentBadge = (sentiment) => {
    if (sentiment === 'positive') {
      return <Badge className="bg-green-100 text-green-800 border-green-200 flex items-center gap-1"><ThumbsUp className="h-3 w-3" />Positive</Badge>;
    }
    if (sentiment === 'negative') {
      return <Badge className="bg-red-100 text-red-800 border-red-200 flex items-center gap-1"><ThumbsDown className="h-3 w-3" />Negative</Badge>;
    }
    return <Badge className="bg-gray-100 text-gray-800 border-gray-200 flex items-center gap-1"><Minus className="h-3 w-3" />Neutral</Badge>;
  };

  const getRatingStars = (rating) => {
    return Array.from({ length: 5 }, (_, i) => (
      <Star
        key={i}
        className={`h-4 w-4 ${i < rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'}`}
      />
    ));
  };

  if (loading && feedbackList.length === 0) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="container mx-auto px-4 py-8 flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Feedback</h1>
          <p className="text-gray-600">Share your thoughts and help us improve AcademiQ</p>
        </div>

        {error && (
          <Alert variant="destructive" className="mb-6">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {success && (
          <Alert className="mb-6 border-green-200 bg-green-50 text-green-800">
            <AlertDescription>{success}</AlertDescription>
          </Alert>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Feedback Form */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5" />
                Submit Feedback
              </CardTitle>
              <CardDescription>Your feedback helps us improve the platform</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="name">Name (Optional)</Label>
                  <Input
                    id="name"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Your name"
                  />
                </div>

                <div>
                  <Label htmlFor="rating">Rating *</Label>
                  <Select
                    value={formData.rating}
                    onValueChange={(value) => setFormData({ ...formData, rating: value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select rating (1-5)" />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 4, 5].map((r) => (
                        <SelectItem key={r} value={String(r)}>
                          <div className="flex items-center gap-2">
                            {getRatingStars(r)}
                            <span className="ml-2">{r} star{r > 1 ? 's' : ''}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="message">Message *</Label>
                  <Textarea
                    id="message"
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    placeholder="Share your feedback..."
                    rows={5}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="faculty">Faculty (Optional)</Label>
                  <Select
                    value={formData.faculty_id}
                    onValueChange={(value) => setFormData({ ...formData, faculty_id: value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select faculty member" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No Faculty</SelectItem>
                      {facultyList
                        .filter((faculty) => {
                          const fid = faculty.faculty_id || faculty._id || faculty.id;
                          return fid != null && fid !== '';
                        })
                        .map((faculty) => {
                          const fid = faculty.faculty_id || faculty._id || faculty.id;
                          return (
                            <SelectItem key={fid} value={String(fid)}>
                              {faculty.name || 'Unknown'}
                            </SelectItem>
                          );
                        })}
                    </SelectContent>
                  </Select>
                </div>

                <Button type="submit" disabled={submitting} className="w-full">
                  {submitting ? 'Submitting...' : 'Submit Feedback'}
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Feedback List */}
          <Card>
            <CardHeader>
              <CardTitle>All Feedback ({feedbackList.length})</CardTitle>
              <CardDescription>Community feedback and reviews</CardDescription>
            </CardHeader>
            <CardContent>
              {feedbackList.length === 0 ? (
                <div className="text-center py-12">
                  <MessageSquare className="mx-auto h-12 w-12 text-gray-400 mb-4" />
                  <h3 className="text-lg font-medium text-gray-900 mb-2">No feedback yet</h3>
                  <p className="text-gray-600">Be the first to share your thoughts!</p>
                </div>
              ) : (
                <div className="space-y-4 max-h-[600px] overflow-y-auto">
                  {feedbackList.map((feedback) => {
                    const feedbackId = feedback._id || feedback.id;
                    return (
                      <Card key={feedbackId} className="bg-gray-50">
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-2">
                                <User className="h-4 w-4 text-gray-500" />
                                <span className="font-semibold">{feedback.userName || 'Anonymous'}</span>
                                {feedback.rating && (
                                  <div className="flex items-center gap-1 ml-2">
                                    {getRatingStars(feedback.rating)}
                                  </div>
                                )}
                                {feedback.sentiment && getSentimentBadge(feedback.sentiment)}
                              </div>
                              <p className="text-gray-700 mb-2">{feedback.message}</p>
                              {feedback.faculty_id && (
                                <p className="text-xs text-gray-500">Faculty ID: {feedback.faculty_id}</p>
                              )}
                              {feedback.publication_id && (
                                <p className="text-xs text-gray-500">Publication ID: {feedback.publication_id}</p>
                              )}
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDelete(feedbackId)}
                              disabled={deletingId === feedbackId}
                              className="ml-2"
                            >
                              <Trash2 className="h-4 w-4 text-red-500" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

