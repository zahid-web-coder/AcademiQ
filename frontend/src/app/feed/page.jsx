'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BookOpen, Calendar, User, Search, Brain, TrendingUp, Eye } from 'lucide-react';
import Link from 'next/link';
import { callBackend } from '@/lib/backendAPI';

export default function FeedPage() {
  const [allPublications, setAllPublications] = useState([]);
  const [loading, setLoading] = useState(true);

  // UI state
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [selectedSummary, setSelectedSummary] = useState('extractive');
  const [currentPage, setCurrentPage] = useState(1);

  const router = useRouter();
  const pageSize = 10;

  const departments = [
    'all',
    'Computer Science and Engineering',
    'Electronics and Communication',
    'Mechanical Engineering',
    'Civil Engineering',
    'Electrical Engineering',
    'Information Science',
    'Artificial Intelligence',
    'Data Science',
  ];

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/auth/signin');
      return;
    }
    (async () => {
      try {
        setLoading(true);

        // ✅ Use the same helper that attaches Authorization header
        let data = await callBackend('/publications?page=1&limit=50', 'GET');

        const list = Array.isArray(data) ? data : (data.publications || []);
        console.log('📰 Feed publications:', list.slice(0, 2)); // Debug: show first 2 items
        setAllPublications(list || []);
      } catch (e) {
        console.error('Feed load failed:', e);
        setAllPublications([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  // Derived: filtered + paginated
  const filtered = useMemo(() => {
    const st = searchTerm.trim().toLowerCase();
    return (allPublications || []).filter((p) => {
      const title = (p.title || '').toLowerCase();
      const journal = (p.journal || '').toLowerCase();
      const authors = (p.authors || '').toLowerCase();
      const dept = (p.department || p.author?.department || '').toLowerCase();

      const matchesDept = selectedDepartment === 'all' || dept === selectedDepartment.toLowerCase();
      const matchesSearch = !st || title.includes(st) || journal.includes(st) || authors.includes(st);

      return matchesDept && matchesSearch;
    });
  }, [allPublications, searchTerm, selectedDepartment]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  useEffect(() => setCurrentPage(1), [searchTerm, selectedDepartment]);

  const getId = (p) => p._id || p.id;
  const getDate = (p) => p.publicationDate || p.createdAt || p.created_at;

  const getSummaryText = (p) => {
    if (typeof p.summary === 'string') return p.summary;

    if (p.summary && typeof p.summary === 'object') {
      if (selectedSummary === 'hybrid' && p.summary.hybrid) return p.summary.hybrid;
      if (selectedSummary === 'extractive' && p.summary.extractive) return p.summary.extractive;
      if (selectedSummary === 'abstractive' && p.summary.abstractive) return p.summary.abstractive;
      return p.summary.hybrid || p.summary.extractive || p.summary.abstractive || '';
    }

    const abs = p.abstract || '';
    return abs ? abs.slice(0, 240) + (abs.length > 240 ? '…' : '') : '';
  };

  const formatDate = (dateString) => {
    if (!dateString) return '—';
    try {
      return new Date(dateString).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    } catch {
      return String(dateString);
    }
  };

  if (loading && allPublications.length === 0) {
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

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Research Feed</h1>
          <p className="text-gray-600">Discover the latest research publications from your institution</p>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-lg shadow-sm border p-4 mb-6">
          <div className="flex flex-col lg:flex-row gap-4">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 h-4 w-4" />
                <Input
                  placeholder="Search publications…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>

            <div className="lg:w-64">
              <Select value={selectedDepartment} onValueChange={setSelectedDepartment}>
                <SelectTrigger><SelectValue placeholder="Select Department" /></SelectTrigger>
                <SelectContent>
                  {departments.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d === 'all' ? 'All Departments' : d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="lg:w-48">
              <Select value={selectedSummary} onValueChange={setSelectedSummary}>
                <SelectTrigger><SelectValue placeholder="Summary Type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="hybrid">Hybrid</SelectItem>
                  <SelectItem value="extractive">Extractive</SelectItem>
                  <SelectItem value="abstractive">Abstractive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* List */}
        <div className="grid gap-6">
          {paged.length === 0 ? (
            <div className="text-center py-12">
              <BookOpen className="mx-auto h-12 w-12 text-gray-400 mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No Publications Yet</h3>
              <p className="text-gray-600 mb-4">Start by adding your first research publication!</p>
              <Button onClick={() => router.push('/profile')}>Add Your First Publication</Button>
            </div>
          ) : (
            paged.map((p) => (
              <Card key={getId(p)} className="hover:shadow-md transition-shadow">
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <CardTitle className="text-xl mb-2 line-clamp-2">{p.title}</CardTitle>
                      <CardDescription className="flex flex-wrap items-center gap-4 text-sm">
                        <span className="flex items-center gap-1"><User className="h-4 w-4" />{p.author?.name ?? p.facultyName ?? p.faculty?.name ?? 'Unknown'}</span>
                        <span className="flex items-center gap-1"><Calendar className="h-4 w-4" />{formatDate(getDate(p))}</span>
                        <span className="flex items-center gap-1"><TrendingUp className="h-4 w-4" />{Number(p.citations ?? p.citationCount ?? p.totalCitations ?? 0) || 0} citations</span>
                      </CardDescription>
                    </div>
                    <Badge variant="secondary" className="ml-4">{p.department ?? p.author?.department ?? '—'}</Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {p.authors && (
                      <div className="flex flex-wrap gap-2">
                        {String(p.authors).split(',').map((a, i) => (
                          <Badge key={i} variant="outline" className="text-xs">{a.trim()}</Badge>
                        ))}
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <Brain className="h-4 w-4 text-blue-600" />
                        <span className="text-sm font-medium text-gray-700">
                          {selectedSummary === 'hybrid' ? 'AI-Generated Summary'
                            : selectedSummary === 'extractive' ? 'Extractive Summary'
                            : 'Abstractive Summary'}
                        </span>
                      </div>
                      <p className="text-gray-600 leading-relaxed">{getSummaryText(p)}</p>
                    </div>
                    {p.keywords && (
                      <div className="flex flex-wrap gap-2">
                        {String(p.keywords).split(',').map((kw, i) => (
                          <Badge key={i} variant="outline" className="text-xs bg-blue-50 text-blue-700 border-blue-200">
                            {kw.trim()}
                          </Badge>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-4 border-t">
                      <div className="text-sm text-gray-500">
                        Published in <span className="font-medium">{p.journal ?? '—'}</span>
                      </div>
                      <Link href={`/publications/${getId(p)}`}>
                        <Button variant="outline" size="sm"><Eye className="h-4 w-4 mr-2" />View Details</Button>
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          )}

          {/* Client-side pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-8">
              <Button variant="outline" onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))} disabled={currentPage === 1}>
                Previous
              </Button>
              <div className="flex items-center gap-2">
                {Array.from({ length: totalPages }, (_, i) => i + 1).slice(0, 5).map((page) => (
                  <Button
                    key={page}
                    variant={currentPage === page ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setCurrentPage(page)}
                  >
                    {page}
                  </Button>
                ))}
              </div>
              <Button
                variant="outline"
                onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                disabled={currentPage === totalPages}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
