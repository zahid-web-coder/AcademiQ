'use client';

import React, { useEffect, useState } from 'react';
import Navbar from '@/components/Navbar';
import { callBackend } from '@/lib/backendAPI';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { BookOpen, Plus, FileText, Trash2 } from 'lucide-react';
import Link from 'next/link';

let __facultyEnsured = false;

export default function MyPublicationsPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [publications, setPublications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const [form, setForm] = useState({
    title: '', authors: '', keywords: '', journal: '',
    volume: '', issue: '', pages: '', publicationDate: '', doi: '', file: null
  });
  const [summary, setSummary] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('token');
    const raw = localStorage.getItem('user');
    if (!token || !raw) { router.push('/auth/signin'); return; }
    const u = JSON.parse(raw);
    setUser(u);
  }, [router]);

  useEffect(() => { if (user) refreshList(); }, [user]);

  const ensureFacultyId = async () => {
    let fid =
      user?.facultyId || user?.faculty_id || user?._id || user?.id ||
      (user?.email ? user.email.split('@')[0] : '');

    if (typeof fid === 'string') fid = fid.trim();
    if (!fid) return '';

    if (!__facultyEnsured || user?.facultyId !== fid) {
      try {
        await callBackend('/add-faculty', 'POST', {
          faculty_id: fid, name: user?.name || 'Unknown',
          department: user?.department || 'General',
        });
      } catch {}
      const updated = { ...user, facultyId: fid };
      setUser(updated);
      try { localStorage.setItem('user', JSON.stringify(updated)); } catch {}
      __facultyEnsured = true;
    }
    return fid;
  };

  const refreshList = async () => {
    setLoading(true); setError('');
    try {
      const fid = await ensureFacultyId();
      if (!fid) { setError('Missing faculty_id on user'); setPublications([]); return; }
      const data = await callBackend(`/publications?faculty_id=${encodeURIComponent(fid)}`, 'GET');
      const list = Array.isArray(data) ? data : (data.publications || data.items || []);
      setPublications(list || []);
    } catch (e) {
      setError('Failed to fetch publications');
    } finally {
      setLoading(false);
    }
  };

  const onFile = (e) => {
    const f = e.target.files?.[0];
    setForm(prev => ({ ...prev, file: f || null }));
    if (f) setOk('File attached!');
  };

  const genSummary = async () => {
    setGenerating(true); setError(''); setOk('');
    try {
      const fid = await ensureFacultyId();
      if (!fid) { setError('Missing faculty_id'); return; }

      // Try text-based first
      const combined = [
        form.title,
        form.journal && `Journal: ${form.journal}`,
        form.authors && `Authors: ${form.authors}`,
        form.keywords && `Keywords: ${form.keywords}`,
        form.doi && `DOI: ${form.doi}`
      ].filter(Boolean).join('\n');

      try {
        const j = await callBackend('/publications/summarize', 'POST', { content: combined, faculty_id: fid });
        const s = j?.summary?.extractive || j?.summary || '';
        if (s) { setSummary(s); setOk('Summary generated'); setGenerating(false); return; }
      } catch {}

      // Fallback to file-based
      if (!form.file) { setError('Attach a PDF/DOCX to generate from file'); return; }
      const fd = new FormData();
      fd.append('file', form.file);
      fd.append('faculty_id', fid);
      const j2 = await callBackend('/publications/summarize', 'POST', fd, true);
      const s2 = j2?.summary?.extractive || j2?.summary || '';
      if (s2) { setSummary(s2); setOk('Summary generated'); }
      else setError('Backend did not return a summary');
    } catch (e) {
      setError('Failed to generate summary');
    } finally {
      setGenerating(false);
    }
  };

  const addPublication = async () => {
    setUploading(true); setError(''); setOk('');
    try {
      const fid = await ensureFacultyId();
      if (!fid) throw new Error('Missing faculty_id');
      if (form.file) {
        const fd = new FormData();
        fd.append('faculty_id', fid);
        Object.entries(form).forEach(([k, v]) => { if (k !== 'file') fd.append(k, v || ''); });
        fd.append('summary', summary || '');
        fd.append('file', form.file);
        await callBackend('/add-publication', 'POST', fd, true);
      } else {
        await callBackend('/add-publication', 'POST', {
          faculty_id: fid, ...form, summary: summary || ''
        });
      }
      setOk('Publication added');
      setShowAdd(false);
      setForm({ title: '', authors: '', keywords: '', journal: '', volume: '', issue: '', pages: '', publicationDate: '', doi: '', file: null });
      setSummary('');
      refreshList();
    } catch (e) {
      setError(e?.message || 'Failed to add publication');
    } finally {
      setUploading(false);
    }
  };

  const removePublication = async (id) => {
    if (!confirm('Delete this publication?')) return;
    setDeletingId(id);
    try {
      await callBackend(`/publications/${id}`, 'DELETE');
      setOk('Publication deleted');
      refreshList();
    } catch (e) {
      setError('Failed to delete');
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="container mx-auto px-4 py-8">
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
          </div>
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
        {ok && <Alert className="mb-6 border-green-200 bg-green-50 text-green-800"><AlertDescription>{ok}</AlertDescription></Alert>}

        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-bold">My Publications ({publications.length})</h1>
          <Dialog open={showAdd} onOpenChange={setShowAdd}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" />Add Publication</Button>
            </DialogTrigger>
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Add New Publication</DialogTitle>
                <DialogDescription>Upload or enter details, optionally generate a summary, then publish.</DialogDescription>
              </DialogHeader>

              <div className="space-y-6">
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="title">Title *</Label>
                    <Input id="title" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Publication title" />
                  </div>
                  <div>
                    <Label htmlFor="journal">Journal *</Label>
                    <Input id="journal" value={form.journal} onChange={e => setForm({ ...form, journal: e.target.value })} placeholder="Journal name" />
                  </div>
                </div>

                <div className="grid md:grid-cols-3 gap-4">
                  <div>
                    <Label htmlFor="publicationDate">Publication Date *</Label>
                    <Input id="publicationDate" type="date" value={form.publicationDate} onChange={e => setForm({ ...form, publicationDate: e.target.value })} />
                  </div>
                  <div>
                    <Label htmlFor="volume">Volume</Label>
                    <Input id="volume" value={form.volume} onChange={e => setForm({ ...form, volume: e.target.value })} />
                  </div>
                  <div>
                    <Label htmlFor="issue">Issue</Label>
                    <Input id="issue" value={form.issue} onChange={e => setForm({ ...form, issue: e.target.value })} />
                  </div>
                </div>

                <div>
                  <Label htmlFor="authors">Authors (comma-separated)</Label>
                  <Input id="authors" value={form.authors} onChange={e => setForm({ ...form, authors: e.target.value })} placeholder="Author 1, Author 2" />
                </div>

                <div>
                  <Label htmlFor="keywords">Keywords (comma-separated)</Label>
                  <Input id="keywords" value={form.keywords} onChange={e => setForm({ ...form, keywords: e.target.value })} placeholder="Keyword 1, Keyword 2" />
                </div>

                <div>
                  <Label htmlFor="doi">DOI</Label>
                  <Input id="doi" value={form.doi} onChange={e => setForm({ ...form, doi: e.target.value })} placeholder="10.1000/182" />
                </div>

                <div>
                  <Label htmlFor="file">Attach File (PDF/DOCX/TXT)</Label>
                  <Input id="file" type="file" accept=".pdf,.docx,.txt" onChange={onFile} className="cursor-pointer mt-2" />
                  {form.file && (
                    <div className="mt-2 flex items-center gap-2 text-sm text-green-600">
                      <FileText className="h-4 w-4" />{form.file.name}
                    </div>
                  )}
                </div>

                <div>
                  <Label htmlFor="summary">Summary</Label>
                  <Textarea id="summary" rows={6} value={summary} onChange={e => setSummary(e.target.value)} placeholder="Generate or write a concise summary" />
                  <div className="mt-2">
                    <Button onClick={genSummary} variant="outline" disabled={generating}>
                      {generating ? 'Generating…' : 'Generate Summary'}
                    </Button>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
                  <Button onClick={addPublication} disabled={uploading}>{uploading ? 'Publishing…' : 'Add Publication'}</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {publications.length === 0 ? (
          <div className="text-center py-16">
            <BookOpen className="mx-auto h-14 w-14 text-gray-300 mb-4" />
            <h3 className="text-xl font-semibold text-gray-900 mb-2">No publications yet</h3>
            <p className="text-gray-600">Click “Add Publication” to publish your research.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {publications.map((p) => {
              const id = p._id || p.id;
              return (
                <Card key={id} className="bg-white">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg">{p.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0">
                    {p.authors && <p className="text-sm text-gray-600">{p.authors}</p>}
                    {p.keywords && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {String(p.keywords).split(',').map((kw, i) => (
                          <Badge key={i} variant="secondary">{kw.trim()}</Badge>
                        ))}
                      </div>
                    )}
                    <div className="mt-3 flex gap-2">
                      {id && <Link href={`/publications/${id}`}><Button variant="outline" size="sm">View</Button></Link>}
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => removePublication(id)}
                        disabled={deletingId === id}
                      >
                        <Trash2 className="h-4 w-4 mr-1" />
                        Delete
                      </Button>
                    </div>
                    {p.publicationDate && (
                      <p className="text-xs text-gray-500 mt-2">
                        Published on {new Date(p.publicationDate).toLocaleDateString()}
                      </p>
                    )}
                    {p.summary?.extractive && (
                      <p className="text-sm mt-2 bg-gray-50 p-2 rounded">
                        <span className="font-semibold">Summary: </span>{p.summary.extractive}
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
