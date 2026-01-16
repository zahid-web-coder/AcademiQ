'use client';

import React, { useEffect, useState } from 'react';
import Navbar from '@/components/Navbar';
import { useParams, useRouter } from 'next/navigation';
import { callBackend } from '@/lib/backendAPI';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, BookOpen, Calendar, Brain, User, Mail, Building2, TrendingUp, FileText } from 'lucide-react';

export default function PublicationDetailPage() {
  const { id } = useParams() || {};
  const router = useRouter();

  const [pub, setPub] = useState(null);
  const [author, setAuthor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    const load = async () => {
      if (!id) {
        setErr('Missing publication id');
        setLoading(false);
        return;
      }
      setLoading(true);
      setErr('');
      try {
        const data = await callBackend(`/publications/${id}`, 'GET');
        const publication = data.publication || data || null;
        console.log('📰 Publication data:', publication); // Debug log
        if (!publication) {
          setErr('Publication not found');
        } else {
          setPub(publication);
        }
      } catch (e) {
        console.error(e);
        // Only show error if it's a 404 or no data
        if (e.message?.includes('404') || e.message?.includes('not found')) {
          setErr('Publication not found');
        } else {
          setErr('Failed to load publication');
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  // Fetch author info if faculty_id exists on publication
  useEffect(() => {
    const fetchAuthor = async () => {
      if (!pub || !pub.faculty_id) {
        setAuthor(null);
        return;
      }
      try {
        const data = await callBackend(`/faculty/${encodeURIComponent(pub.faculty_id)}?includeMetrics=1`, 'GET');
        console.log('📊 Author data fetched:', data); // Debug log
        if (data && data.ok !== false) {
          const fac = data.faculty || data.data?.faculty || data || null;
          console.log('👤 Author extracted:', fac); // Debug log
          setAuthor(fac);
        } else {
          setAuthor(null);
        }
      } catch (e) {
        setAuthor(null);
      }
    };
    fetchAuthor();
  }, [pub]);

  const fmtDate = (iso) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    } catch {
      return String(iso);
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

  if (err || !pub) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="container mx-auto px-4 py-12 text-center">
          <BookOpen className="mx-auto h-12 w-12 text-gray-400 mb-4" />
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Publication Not Found</h3>
          <p className="text-gray-600 mb-6">{err || 'The publication you are looking for does not exist.'}</p>
          <Button onClick={() => router.push('/publications')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Publications
          </Button>
        </div>
      </div>
    );
  }

  const title = pub.title || 'Untitled';
  const abstract = pub.abstract || '';
  const publicationDate = pub.publicationDate || pub.createdAt || pub.created_at;
  
  // Handle summary: can be string or object
  const getSummaryContent = () => {
    if (!pub.summary) return null;
    if (typeof pub.summary === 'string') {
      return { type: 'string', content: pub.summary };
    }
    if (typeof pub.summary === 'object') {
      return {
        type: 'object',
        extractive: pub.summary.extractive || '',
        abstractive: pub.summary.abstractive || '',
        hybrid: pub.summary.hybrid || ''
      };
    }
    return null;
  };

  const summaryContent = getSummaryContent();
  const authors = pub.authors ? String(pub.authors).split(',').map(a => a.trim()) : [];
  const keywords = pub.keywords ? String(pub.keywords).split(',').map(k => k.trim()) : [];

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <div className="container mx-auto px-4 py-8">
        <Button variant="outline" onClick={() => router.push('/publications')} className="mb-6">
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Publications
        </Button>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-2xl mb-2">{title}</CardTitle>
                <CardDescription className="flex flex-wrap items-center gap-4 text-sm">
                  {pub.journal && (
                    <span className="flex items-center gap-1">
                      <FileText className="h-4 w-4" />
                      {pub.journal}
                    </span>
                  )}
                  {publicationDate && (
                    <span className="flex items-center gap-1">
                      <Calendar className="h-4 w-4" />
                      {fmtDate(publicationDate)}
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <TrendingUp className="h-4 w-4" />
                    {(pub.citations ?? 0)} citations
                  </span>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Publication Details */}
                <div className="grid grid-cols-2 gap-4 text-sm">
                  {pub.doi && (
                    <div>
                      <span className="font-medium text-gray-700">DOI:</span>
                      <span className="ml-2 text-gray-600">{pub.doi}</span>
                    </div>
                  )}
                  {pub.volume && (
                    <div>
                      <span className="font-medium text-gray-700">Volume:</span>
                      <span className="ml-2 text-gray-600">{pub.volume}</span>
                    </div>
                  )}
                  {pub.issue && (
                    <div>
                      <span className="font-medium text-gray-700">Issue:</span>
                      <span className="ml-2 text-gray-600">{pub.issue}</span>
                    </div>
                  )}
                  {pub.pages && (
                    <div>
                      <span className="font-medium text-gray-700">Pages:</span>
                      <span className="ml-2 text-gray-600">{pub.pages}</span>
                    </div>
                  )}
                </div>

                {/* Authors */}
                {authors.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-gray-900 mb-2">Authors</h4>
                    <div className="flex flex-wrap gap-2">
                      {authors.map((author, idx) => (
                        <Badge key={idx} variant="outline" className="text-sm">
                          {author}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Keywords */}
                {keywords.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-gray-900 mb-2">Keywords</h4>
                    <div className="flex flex-wrap gap-2">
                      {keywords.map((keyword, idx) => (
                        <Badge key={idx} variant="outline" className="text-sm bg-blue-50 text-blue-700 border-blue-200">
                          {keyword}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Abstract */}
                {abstract && (
                  <div className="space-y-2">
                    <h4 className="font-semibold text-gray-900">Abstract</h4>
                    <p className="text-gray-700 leading-relaxed whitespace-pre-line">{abstract}</p>
                  </div>
                )}

                {/* AI Summary */}
                {summaryContent && (
                  <div className="space-y-2">
                    <h4 className="font-semibold text-gray-900 flex items-center gap-2">
                      <Brain className="h-5 w-5 text-blue-600" />
                      AI Summary
                    </h4>
                    <div className="bg-blue-50 border border-blue-100 rounded-lg p-4">
                      {summaryContent.type === 'string' ? (
                        <p className="text-gray-800 leading-relaxed whitespace-pre-line">{summaryContent.content}</p>
                      ) : (
                        <div className="space-y-4">
                          {summaryContent.extractive && (
                            <div>
                              <p className="text-sm font-medium text-gray-700 mb-1">Extractive Summary:</p>
                              <p className="text-gray-800 leading-relaxed">{summaryContent.extractive}</p>
                            </div>
                          )}
                          {summaryContent.abstractive && (
                            <div>
                              <p className="text-sm font-medium text-gray-700 mb-1">Abstractive Summary:</p>
                              <p className="text-gray-800 leading-relaxed">{summaryContent.abstractive}</p>
                            </div>
                          )}
                          {summaryContent.hybrid && (
                            <div>
                              <p className="text-sm font-medium text-gray-700 mb-1">Hybrid Summary:</p>
                              <p className="text-gray-800 leading-relaxed">{summaryContent.hybrid}</p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Author Side Card */}
          <div className="lg:col-span-1">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <User className="h-5 w-5" />
                  Author Information
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {author ? (
                  <div className="space-y-3">
                    <p className="font-semibold text-lg">{author.name || 'Unknown'}</p>
                    {author.department && (
                      <p className="text-sm text-gray-600 flex items-center gap-1">
                        <Building2 className="h-4 w-4" />
                        {author.department}
                      </p>
                    )}
                    {(author.email || author.Email) && (
                      <p className="text-sm text-gray-600 flex items-center gap-1">
                        <Mail className="h-4 w-4" />
                        {author.email || author.Email}
                      </p>
                    )}
                    <div className="flex flex-col gap-2 text-sm text-gray-700 pt-2 border-t">
                      <div className="flex items-center justify-between">
                        <span className="text-gray-600">h-index:</span>
                        <span className="font-semibold">{Number(author.hIndex ?? 0)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-gray-600">Citations:</span>
                        <span className="font-semibold">{Number(author.totalCitations ?? author.citations ?? 0)}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-gray-600 text-sm">Author information not available</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
