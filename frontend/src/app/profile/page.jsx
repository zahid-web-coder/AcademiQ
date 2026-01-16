'use client';
import React, { useState, useEffect } from 'react';
import Navbar from '@/components/Navbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { User, Edit, BookOpen, Plus, FileText, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { callBackend } from '@/lib/backendAPI';

let __facultyEnsured = false;

export default function ProfilePage() {
  const [user, setUser] = useState(null);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [publications, setPublications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [showAddPublication, setShowAddPublication] = useState(false);
  const [deletingPublication, setDeletingPublication] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const router = useRouter();

  const [editForm, setEditForm] = useState({ name: '', bio: '', userType: '' });
  const [publicationForm, setPublicationForm] = useState({
    title: '', authors: '', keywords: '', journal: '', volume: '', issue: '', pages: '', publicationDate: '', doi: '', file: null
  });
  const [summaries, setSummaries] = useState({ summary: '' });

  useEffect(() => {
    const token = localStorage.getItem('token');
    const userData = localStorage.getItem('user');
    if (!token || !userData) {
      router.push('/auth/signin');
      return;
    }
    const parsedUser = JSON.parse(userData);
    if (!parsedUser.facultyId && parsedUser._id) {
      parsedUser.facultyId = parsedUser._id;
      try { localStorage.setItem('user', JSON.stringify(parsedUser)); } catch {}
    }
    setUser(parsedUser);
    setEditForm({ name: parsedUser.name, bio: parsedUser.bio || '', userType: parsedUser.userType });
  }, [router]);

  useEffect(() => {
    if (user) fetchUserPublications();
  }, [user]);

  const ensureFacultyId = async () => {
    let fid =
      user?.facultyId ||
      user?.faculty_id ||
      user?._id ||
      user?.id ||
      (user?.email ? user.email.split('@')[0] : "");

    if (typeof fid === 'string') fid = fid.trim();
    if (!fid) return "";

    if (!__facultyEnsured || user?.facultyId !== fid) {
      try {
        await callBackend('/add-faculty', 'POST', {
          faculty_id: fid,
          name: user?.name || 'Unknown',
          department: user?.department || 'General',
        });
      } catch (e) {
        console.warn('ensureFacultyId upsert warning:', e?.message || e);
      }
      const updated = { ...user, facultyId: fid };
      setUser(updated);
      try { localStorage.setItem('user', JSON.stringify(updated)); } catch {}
      __facultyEnsured = true;
    }
    return fid;
  };

  const fetchUserPublications = async () => {
    setLoading(true);
    setError('');
    try {
      const fid = await ensureFacultyId();
      if (!fid) {
        setError('Missing faculty_id. Please sign out and sign in again, or set a faculty id.');
        setPublications([]);
        return;
      }
      const data = await callBackend(`/publications?faculty_id=${encodeURIComponent(fid)}`, 'GET');
      const list = Array.isArray(data) ? data : (data.publications || data.items || []);
      setPublications(list || []);
    } catch (err) {
      console.error('Error fetching publications:', err);
      setError('Failed to fetch publications');
    } finally {
      setLoading(false);
    }
  };

  const handleEditProfile = async () => {
    try {
      const data = await callBackend('/users/profile', 'PUT', editForm);
      setUser(data.user);
      localStorage.setItem('user', JSON.stringify(data.user));
      setEditing(false);
      setSuccess('Profile updated successfully');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.message || 'Failed to update profile');
    }
  };

  // >>> Updated file-type validation <<<
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase();
    const extOk = ['pdf','docx','txt'].includes(ext || '');

    if (!extOk) {
      setError('Only .pdf, .docx, .txt files are allowed');
      return;
    }

    setError('');
    setPublicationForm({ ...publicationForm, file });
    setSuccess('File attached successfully');
  };

  const generateSummaries = async () => {
    const fid = await ensureFacultyId();
    if (!fid) { setError('Missing faculty_id'); return; }

    setGeneratingSummary(true);
    setError('');
    setSuccess('');

    try {
      const combined = [
        publicationForm.title,
        publicationForm.journal && `Journal: ${publicationForm.journal}`,
        publicationForm.authors && `Authors: ${publicationForm.authors}`,
        publicationForm.keywords && `Keywords: ${publicationForm.keywords}`,
        publicationForm.doi && `DOI: ${publicationForm.doi}`
      ].filter(Boolean).join('\n');

      // Try text-based first
      try {
        const j = await callBackend('/publications/summarize', 'POST', { content: combined, faculty_id: fid });
        const s = j?.summary?.extractive || j?.summary || '';
        if (s) {
          setSummaries({ summary: s });
          setSuccess('Summary generated successfully');
          setGeneratingSummary(false);
          return;
        }
      } catch (_) {}

      // Fallback to file-based
      if (!publicationForm.file) {
        setError('Please attach a PDF/DOCX/TXT to use file-based summarization');
        setGeneratingSummary(false);
        return;
      }
      const fd = new FormData();
      fd.append('file', publicationForm.file);
      fd.append('faculty_id', fid);
      const d2 = await callBackend('/publications/summarize', 'POST', fd, true);
      const s2 = d2?.summary?.extractive || d2?.summary || '';
      if (s2) {
        setSummaries({ summary: s2 });
        setSuccess('Summary generated successfully');
      } else {
        setError('Backend did not return a summary');
      }
    } catch (err) {
      setError(err.message || 'Failed to generate summary');
    } finally {
      setGeneratingSummary(false);
    }
  };

  const handleDeletePublication = async (publicationId) => {
    if (!confirm('Are you sure you want to delete this publication?')) return;
    setDeletingPublication(publicationId);
    try {
      await callBackend(`/publications/${publicationId}`, 'DELETE');
      setSuccess('Publication deleted successfully');
      fetchUserPublications();
    } catch (err) {
      setError(err.message || 'Failed to delete publication');
    } finally {
      setDeletingPublication(null);
    }
  };

  const handleDeleteAccount = async () => {
    if (!confirm('Are you sure you want to delete your account? This cannot be undone.')) return;
    setDeletingAccount(true);
    try {
      await callBackend('/users/profile', 'DELETE');
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      router.push('/auth/signin');
    } catch (err) {
      setError(err.message || 'Failed to delete account');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleSubmitPublication = async () => {
    setUploading(true);
    setError('');
    setSuccess('');
    try {
      const fid = await ensureFacultyId();
      if (!fid) throw new Error('Missing faculty_id');

      if (publicationForm.file) {
        const formData = new FormData();
        formData.append('faculty_id', fid);
        formData.append('title', publicationForm.title || '');
        formData.append('authors', publicationForm.authors || '');
        formData.append('keywords', publicationForm.keywords || '');
        formData.append('journal', publicationForm.journal || '');
        formData.append('volume', publicationForm.volume || '');
        formData.append('issue', publicationForm.issue || '');
        formData.append('pages', publicationForm.pages || '');
        formData.append('publicationDate', publicationForm.publicationDate || '');
        formData.append('doi', publicationForm.doi || '');
        formData.append('summary', summaries.summary || '');
        formData.append('file', publicationForm.file);
        await callBackend('/add-publication', 'POST', formData, true);
      } else {
        const payload = {
          faculty_id: fid,
          title: publicationForm.title || '',
          authors: publicationForm.authors || '',
          keywords: publicationForm.keywords || '',
          journal: publicationForm.journal || '',
          volume: publicationForm.volume || '',
          issue: publicationForm.issue || '',
          pages: publicationForm.pages || '',
          publicationDate: publicationForm.publicationDate || '',
          doi: publicationForm.doi || '',
          summary: summaries.summary || ''
        };
        await callBackend('/add-publication', 'POST', payload, false);
      }

      setSuccess('Publication added successfully');
      setShowAddPublication(false);
      setPublicationForm({
        title: '', authors: '', keywords: '', journal: '', volume: '', issue: '', pages: '', publicationDate: '', doi: '', file: null
      });
      setSummaries({ summary: '' });
      fetchUserPublications();
    } catch (err) {
      setError(err.message || 'Failed to add publication');
    } finally {
      setUploading(false);
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return '—';
    try {
      return new Date(dateString).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    } catch {
      return String(dateString);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="container mx-auto px-4 py-8 flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <div className="container mx-auto px-4 py-8">
        {error && <Alert variant="destructive" className="mb-6"><AlertDescription>{error}</AlertDescription></Alert>}
        {success && <Alert className="mb-6 border-green-200 bg-green-50 text-green-800"><AlertDescription>{success}</AlertDescription></Alert>}

        <div className="flex flex-col gap-8">
          {/* Profile */}
          <div className="lg:col-span-1">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2"><User className="h-5 w-5" />Profile</CardTitle>
                  <Button variant="ghost" size="sm" onClick={() => setEditing(!editing)}><Edit className="h-4 w-4" /></Button>
                </div>
              </CardHeader>
              <CardContent>
                {editing ? (
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="name">Name</Label>
                      <Input id="name" value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} />
                    </div>
                    <div>
                      <Label htmlFor="bio">Bio</Label>
                      <Textarea id="bio" value={editForm.bio} onChange={e => setEditForm({ ...editForm, bio: e.target.value })} rows={3} />
                    </div>
                    <div>
                      <Label htmlFor="userType">User Type</Label>
                      <Input id="userType" value={editForm.userType} disabled className="bg-gray-100" />
                    </div>
                    <div className="flex gap-2">
                      <Button onClick={handleEditProfile} size="sm">Save</Button>
                      <Button variant="outline" onClick={() => setEditing(false)} size="sm">Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 text-center">
                    <div className="w-20 h-20 bg-linear-to-r from-blue-600 to-purple-600 rounded-full flex items-center justify-center mx-auto mb-4">
                      <span className="text-white text-2xl font-bold">{user.name.split(' ').map(n => n[0]).join('')}</span>
                    </div>
                    <h3 className="text-xl font-semibold">{user.name}</h3>
                    <p className="text-gray-600">{user.userType}</p>
                    <div className="space-y-2 text-sm mt-2">
                      <div><span className="font-medium">Email:</span> {user.email}</div>
                      <div><span className="font-medium">Department:</span> {user.department}</div>
                      {user.bio && <div><span className="font-medium">Bio:</span><p className="mt-1 text-gray-600">{user.bio}</p></div>}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Publications */}
          <div className="lg:col-span-2">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2"><BookOpen className="h-5 w-5" />My Publications ({publications.length})</CardTitle>
                  <Dialog open={showAddPublication} onOpenChange={setShowAddPublication}>
                    <DialogTrigger asChild>
                      <Button><Plus className="h-4 w-4 mr-2" />Add Publication</Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                      <DialogHeader>
                        <DialogTitle>Add New Publication</DialogTitle>
                        <DialogDescription>Upload your research paper and generate AI-powered summaries</DialogDescription>
                      </DialogHeader>

                      <div className="space-y-6">
                        <div className="grid md:grid-cols-2 gap-4">
                          <div>
                            <Label htmlFor="title">Title *</Label>
                            <Input id="title" value={publicationForm.title} onChange={e => setPublicationForm({ ...publicationForm, title: e.target.value })} placeholder="Publication title" />
                          </div>
                          <div>
                            <Label htmlFor="journal">Journal *</Label>
                            <Input id="journal" value={publicationForm.journal} onChange={e => setPublicationForm({ ...publicationForm, journal: e.target.value })} placeholder="Journal name" />
                          </div>
                        </div>

                        <div className="grid md:grid-cols-3 gap-4">
                          <div>
                            <Label htmlFor="publicationDate">Publication Date *</Label>
                            <Input id="publicationDate" type="date" value={publicationForm.publicationDate} onChange={e => setPublicationForm({ ...publicationForm, publicationDate: e.target.value })} />
                          </div>
                          <div>
                            <Label htmlFor="volume">Volume</Label>
                            <Input id="volume" value={publicationForm.volume} onChange={e => setPublicationForm({ ...publicationForm, volume: e.target.value })} placeholder="Volume" />
                          </div>
                          <div>
                            <Label htmlFor="issue">Issue</Label>
                            <Input id="issue" value={publicationForm.issue} onChange={e => setPublicationForm({ ...publicationForm, issue: e.target.value })} placeholder="Issue" />
                          </div>
                        </div>

                        <div>
                          <Label htmlFor="authors">Authors (comma-separated) *</Label>
                          <Input id="authors" value={publicationForm.authors} onChange={e => setPublicationForm({ ...publicationForm, authors: e.target.value })} placeholder="Author 1, Author 2" />
                        </div>

                        <div>
                          <Label htmlFor="keywords">Keywords (comma-separated)</Label>
                          <Input id="keywords" value={publicationForm.keywords} onChange={e => setPublicationForm({ ...publicationForm, keywords: e.target.value })} placeholder="Keyword 1, Keyword 2" />
                        </div>

                        <div>
                          <Label htmlFor="doi">DOI</Label>
                          <Input id="doi" value={publicationForm.doi} onChange={e => setPublicationForm({ ...publicationForm, doi: e.target.value })} placeholder="10.1000/182" />
                        </div>

                        <div>
                          <Label htmlFor="file">Attach Publication File (.pdf/.docx/.txt)</Label>
                          <div className="mt-2">
                            <Input id="file" type="file" accept=".pdf,.docx,.txt" onChange={handleFileUpload} className="cursor-pointer" />
                          </div>
                          {publicationForm.file && (
                            <div className="mt-2 flex items-center gap-2 text-sm text-green-600">
                              <FileText className="h-4 w-4" />{publicationForm.file.name}
                            </div>
                          )}
                        </div>

                        <div>
                          <Label htmlFor="summary">Summary</Label>
                          <Textarea id="summary" value={summaries.summary} onChange={e => setSummaries({ summary: e.target.value })} rows={6} placeholder="Generate or write a concise summary of your publication" />
                          <div className="mt-2 flex gap-2">
                            <Button onClick={generateSummaries} disabled={generatingSummary} variant="outline">
                              {generatingSummary ? 'Generating summary...' : 'Generate Summary'}
                            </Button>
                            {summaries.summary && (
                              <span className="text-sm text-green-600 ml-2">Summary ready! You can edit before publishing.</span>
                            )}
                          </div>
                        </div>

                        <div className="flex justify-end gap-2">
                          <Button variant="outline" onClick={() => setShowAddPublication(false)}>Cancel</Button>
                          <Button onClick={handleSubmitPublication} disabled={uploading}>{uploading ? 'Publishing...' : 'Add Publication'}</Button>
                        </div>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </CardHeader>

              <CardContent>
                {publications.length === 0 ? (
                  <div className="text-center py-12">
                    <BookOpen className="mx-auto h-12 w-12 text-gray-400 mb-4" />
                    <h3 className="text-lg font-medium text-gray-900 mb-2">No publications yet</h3>
                    <p className="text-gray-600">Click "Add Publication" to publish your research papers.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {publications.map(pub => {
                      const pubId = pub._id || pub.id;
                      const getSummaryText = () => {
                        if (pub.summary?.extractive) return pub.summary.extractive;
                        if (pub.summary?.hybrid) return pub.summary.hybrid;
                        if (pub.summary?.abstractive) return pub.summary.abstractive;
                        if (typeof pub.summary === 'string') return pub.summary;
                        if (pub.abstract) {
                          const abs = String(pub.abstract);
                          return abs.length > 200 ? abs.slice(0, 200) + '…' : abs;
                        }
                        return null;
                      };
                      const summaryText = getSummaryText();
                      return (
                        <Card key={pubId} className="bg-gray-50">
                          <CardContent>
                            <div className="flex justify-between items-start">
                              <div className="flex-1">
                                <h4 className="font-semibold text-lg">{pub.title}</h4>
                                {pub.authors && <p className="text-sm text-gray-600">{pub.authors}</p>}
                                {pub.keywords && (
                                  <div className="mt-1 flex flex-wrap gap-2">
                                    {String(pub.keywords).split(',').map((kw, idx) => <Badge key={idx} variant="secondary">{kw.trim()}</Badge>)}
                                  </div>
                                )}
                                {pub.publicationDate && (
                                  <p className="text-xs text-gray-500 mt-1">Published on {formatDate(pub.publicationDate)}</p>
                                )}
                                {summaryText && (
                                  <p className="text-sm mt-2 bg-gray-50 p-2 rounded">
                                    <span className="font-semibold">Summary: </span>{summaryText}
                                  </p>
                                )}
                              </div>
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => handleDeletePublication(pubId)}
                                disabled={deletingPublication === pubId}
                              >
                                <Trash2 className="h-4 w-4" />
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

          <div className="flex justify-center mt-8">
            <Button variant="destructive" onClick={handleDeleteAccount} disabled={deletingAccount}>
              {deletingAccount ? 'Deleting Account...' : 'Delete Account'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
