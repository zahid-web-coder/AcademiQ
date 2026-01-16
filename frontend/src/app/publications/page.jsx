'use client';
import React, { useEffect, useMemo, useState } from 'react';
import Navbar from '@/components/Navbar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { BookOpen, Calendar, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { callBackend } from '@/lib/backendAPI';

export default function PublicationsPage() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setErr('');
      try {
        const data = await callBackend(`/publications?page=${page}&limit=${limit}`, 'GET');
        const list = Array.isArray(data) ? data : (data.items || data.publications || []);
        console.log('📚 Publications fetched (page', page, '):', list.slice(0, 2)); // Debug: show first 2 items
        setItems(list);
        setTotal(data.total || list.length);
      } catch (e) {
        setErr(e.message || 'Failed to load publications');
        setItems([]);
        setTotal(0);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [page, limit]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(p =>
      (p.title || '').toLowerCase().includes(q) ||
      (p.journal || '').toLowerCase().includes(q) ||
      (p.authors || '').toLowerCase().includes(q) ||
      (p.keywords || '').toLowerCase().includes(q)
    );
  }, [items, search]);

  const hasPrev = page > 1;
  const hasNext = page * limit < total;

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

  if (err) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="container mx-auto px-4 py-8">
          <div className="text-center py-12">
            <BookOpen className="mx-auto h-12 w-12 text-gray-400 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">Publications Error</h3>
            <p className="text-gray-600 mb-4">{err}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <div className="container mx-auto px-4 py-8">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Publications</h1>
          <p className="text-gray-600">Discover and explore academic publications</p>
        </div>

        {/* Search */}
        <div className="bg-white rounded-lg shadow-sm border p-4 mb-6">
          <input
            className="w-full border rounded-md px-3 py-2 text-sm outline-none focus:ring focus:ring-blue-200"
            placeholder="Search by title, authors, journal, keywords…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Grid */}
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.length === 0 ? (
            <div className="col-span-full text-center py-12">
              <BookOpen className="mx-auto h-12 w-12 text-gray-400 mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No Publications Found</h3>
              <p className="text-gray-600 mb-4">Try adjusting your search or add a new publication from your profile.</p>
            </div>
          ) : (
            filtered.map((p) => {
              const getId = (pub) => pub._id || pub.id;
              const id = getId(p);
              // Robust citation mapping
              const citations = Number(p.citations ?? p.citationCount ?? p.totalCitations ?? p.citation_count ?? 0) || 0;
              return (
                <Card key={id} className="hover:shadow-lg transition-shadow">
                  <CardHeader className="p-4 sm:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <CardTitle className="text-lg sm:text-xl mb-2">{p.title}</CardTitle>
                        <CardDescription className="text-sm">
                          Published in <span className="font-medium">{p.journal || '—'}</span>
                        </CardDescription>
                      </div>
                      <div className="flex items-center space-x-2 text-sm text-gray-600">
                        <TrendingUp className="h-4 w-4 text-gray-500" />
                        <span>{citations} citations</span>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-6">
                    {p.keywords && (
                      <div className="flex flex-wrap gap-2 mb-3">
                        {String(p.keywords).split(',').slice(0, 4).map((kw, i) => (
                          <Badge key={i} variant="secondary">{kw.trim()}</Badge>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-2 text-sm text-gray-600">
                      <Calendar className="h-4 w-4 text-gray-500" />
                      <span>
                        {p.publicationDate
                          ? new Date(p.publicationDate).toLocaleDateString()
                          : (p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '—')}
                      </span>
                    </div>
                    <Link href={`/publications/${id}`}>
                      <Button className="mt-4 w-full">View Details</Button>
                    </Link>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>

        {/* Pagination */}
        {total > limit && (
          <div className="flex items-center justify-center gap-3 mt-8">
            <Button variant="outline" disabled={!hasPrev} onClick={() => setPage(p => Math.max(1, p - 1))}>
              Prev
            </Button>
            <span className="text-sm text-gray-600">Page {page} of {Math.max(1, Math.ceil(total / limit))}</span>
            <Button variant="outline" disabled={!hasNext} onClick={() => setPage(p => p + 1)}>
              Next
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
