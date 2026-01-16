'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Brain, User, TrendingUp, BarChart3, LogOut, BookOpen, Mail, Calendar, ArrowLeft } from 'lucide-react';
import { api, callBackendOrThrow, callBackend } from '@/lib/backendAPI';

export default function FacultyProfile() {
  const params = useParams();
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [faculty, setFaculty] = useState(null);
  const [publications, setPublications] = useState([]);
  const [loading, setLoading] = useState(true);

  // Open Gmail compose in new tab; fallback to mailto if blocked/unavailable
  const openEmailCompose = (email, subject = '', body = '') => {
    if (!email) return;
    const gmailUrl =
      `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}` +
      (subject ? `&su=${encodeURIComponent(subject)}` : '') +
      (body ? `&body=${encodeURIComponent(body)}` : '');
    const win = typeof window !== 'undefined' ? window.open(gmailUrl, '_blank') : null;
    if (!win) {
      const sep = subject || body ? '?' : '';
      const mailto =
        `mailto:${encodeURIComponent(email)}${sep}` +
        (subject ? `subject=${encodeURIComponent(subject)}` : '') +
        (body ? `${subject ? '&' : ''}body=${encodeURIComponent(body)}` : '');
      if (typeof window !== 'undefined') window.location.href = mailto;
    }
  };

  const facultyId = typeof params?.id === 'string' ? params.id : Array.isArray(params?.id) ? params.id[0] : '';

  useEffect(() => {
    const userData = localStorage.getItem('user');
    if (!userData) {
      window.location.href = '/auth/signin';
      return;
    }

    try {
      const parsedUser = JSON.parse(userData);
      setUser(parsedUser);
    } catch {
      localStorage.removeItem('user');
      window.location.href = '/auth/signin';
      return;
    }

    if (facultyId) fetchFaculty(facultyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facultyId]);

  const computeTotalCitations = (pubs) => {
    return (pubs || []).reduce((sum, p) => sum + (Number(p?.citations ?? 0) || 0), 0);
  };

  const computeHIndex = (pubs) => {
    const cites = (pubs || [])
      .map((p) => Number(p?.citations ?? 0) || 0)
      .sort((a, b) => b - a);

    let h = 0;
    for (let i = 0; i < cites.length; i++) {
      const rank = i + 1;
      if (cites[i] >= rank) h = rank;
      else break;
    }
    return h;
  };

  const normalizePublication = (p) => {
    const created =
      p?.createdAt ||
      p?.created_at ||
      p?.createdAt?.$date ||
      p?.created_at?.$date ||
      null;

    const createdAt = created ? new Date(created) : null;

    return {
      id: p?.id || p?._id || '',
      title: p?.title || 'Untitled',
      authors: p?.authors || '',
      journal: p?.journal || '',
      year: p?.year || (p?.publicationDate ? String(p.publicationDate).slice(0, 4) : ''),
      createdAt: createdAt ? createdAt.toISOString() : new Date().toISOString(),
      citations: Number(p?.citations ?? 0) || 0,
      hybridSummary: p?.hybrid_summary || p?.hybridSummary || p?.summary || '',
      abstract: p?.abstract || '',
      doi: p?.doi || '',
    };
  };

  const fetchFaculty = async (id) => {
    try {
      setLoading(true);

      // 1) Try the best endpoint: include metrics + publications
      const detail = await api.getFacultyDetail(id);
      if (detail?.ok === false && detail?.status === 404) {
        setFaculty(null);
        setPublications([]);
        return;
      }

      if (detail && detail.ok !== false) {
        const fac = detail?.faculty || detail?.data?.faculty || detail?.facultyDoc || detail || null;
        let pubsRaw = detail?.publications || detail?.items || detail?.publicationsList || [];
        let pubs = Array.isArray(pubsRaw) ? pubsRaw.map(normalizePublication) : [];

        // Fallback fetch for publications if missing/empty
        if (!pubs || pubs.length === 0) {
          const pubsRes = await callBackend(`/publications?faculty_id=${encodeURIComponent(id)}`, 'GET');
          const fallbackList = Array.isArray(pubsRes) ? pubsRes : (pubsRes?.items || pubsRes?.publications || []);
          pubs = Array.isArray(fallbackList) ? fallbackList.map(normalizePublication) : [];
        }

        const totalCitations = detail?.metrics?.totalCitations ?? computeTotalCitations(pubs);
        const hIndex = detail?.metrics?.hIndex ?? computeHIndex(pubs);

        const view = fac
          ? {
              ...fac,
              designation: fac?.designation || fac?.userType || 'Faculty',
              role: fac?.role || 'Faculty',
              specialization: fac?.specialization || '',
              email: fac?.email || '',
              bio: fac?.bio || '',
              publications: pubs,
              citations: Number(totalCitations) || 0,
              hIndex: Number(hIndex) || 0,
            }
          : null;

        setFaculty(view);
        setPublications(pubs);
        return;
      }

      // 2) Fallback: fetch faculty + publications separately
      const facRes = await callBackendOrThrow(`/faculty/${encodeURIComponent(id)}`, 'GET');
      if (facRes?.ok === false && facRes?.status === 404) {
        setFaculty(null);
        setPublications([]);
        return;
      }
      const fac = facRes?.faculty || facRes?.data?.faculty || facRes || null;

      const pubsRes = await callBackend(`/publications?faculty_id=${encodeURIComponent(id)}`, 'GET');
      const pubsRaw = Array.isArray(pubsRes) ? pubsRes : (pubsRes?.items || pubsRes?.publications || []);
      const pubs = Array.isArray(pubsRaw) ? pubsRaw.map(normalizePublication) : [];

      const totalCitations = computeTotalCitations(pubs);
      const hIndex = computeHIndex(pubs);

      const view = fac
        ? {
            ...fac,
            designation: fac?.designation || fac?.userType || 'Faculty',
            role: fac?.role || 'Faculty',
            specialization: fac?.specialization || '',
            email: fac?.email || '',
            bio: fac?.bio || '',
            publications: pubs,
            citations: totalCitations,
            hIndex,
          }
        : null;

      setFaculty(view);
      setPublications(pubs);
    } catch (error) {
      console.error('Error fetching faculty:', error);
      // Graceful failure; show Not Found state instead of redirecting
      setFaculty(null);
      setPublications([]);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('user');
    window.location.href = '/';
  };

  // --- Loading State ---
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <Brain className="h-12 w-12 text-blue-600 animate-pulse mx-auto mb-4" />
          <p className="text-slate-600">Loading faculty profile...</p>
        </div>
      </div>
    );
  }

  // --- Not Found State ---
  if (!faculty) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <User className="h-16 w-16 text-slate-300 mx-auto mb-4" />
          <h3 className="text-xl font-semibold text-slate-900 mb-2">Faculty not found</h3>
          <Link href="/faculty">
            <Button>Back to Faculty Directory</Button>
          </Link>
        </div>
      </div>
    );
  }

  // Derived stats for UI (no hardcoding)
  const totalPubs = publications.length;
  const totalCitations = Number(faculty.citations ?? 0) || 0;
  const avgCitesPerPaper = totalPubs > 0 ? Math.round(totalCitations / totalPubs) : 0;

  // --- Main Render ---
  return (
    <div className="min-h-screen bg-slate-50">
      {/* Navbar (keep exactly as-is) */}
      <nav className="border-b bg-white sticky top-0 z-50">
        <div className="container mx-auto px-4 py-3">
          <div className="flex justify-between items-center">
            <div className="flex items-center space-x-8">
              <Link href="/feed" className="flex items-center space-x-2">
                <Brain className="h-8 w-8 text-blue-600" />
                <span className="text-2xl font-bold text-slate-900">AcademiQ</span>
              </Link>
              <div className="hidden md:flex items-center space-x-6">
                <Link href="/faculty" className="flex items-center space-x-2 text-blue-600">
                  <User className="h-4 w-4" />
                  <span>Faculty</span>
                </Link>
                <Link href="/rankings" className="flex items-center space-x-2 text-slate-600 hover:text-blue-600">
                  <TrendingUp className="h-4 w-4" />
                  <span>Rankings</span>
                </Link>
                <Link href="/analytics" className="flex items-center space-x-2 text-slate-600 hover:text-blue-600">
                  <BarChart3 className="h-4 w-4" />
                  <span>Analytics</span>
                </Link>
                <Link href="/profile" className="flex items-center space-x-2 text-slate-600 hover:text-blue-600">
                  <User className="h-4 w-4" />
                  <span>Profile</span>
                </Link>
              </div>
            </div>
            <div className="flex items-center space-x-4">
              <Button variant="outline" size="sm" onClick={handleLogout}>
                <LogOut className="h-4 w-4 mr-2" />
                Logout
              </Button>
            </div>
          </div>
        </div>
      </nav>

      {/* Profile Content */}
      <div className="container mx-auto px-4 py-8">
        <Button variant="ghost" className="mb-6" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Faculty
        </Button>

        {/* Faculty Bio Card */}
        <Card className="mb-8">
          <CardHeader>
            <div className="flex items-center space-x-4">
              <Avatar className="h-20 w-20">
                <AvatarImage src={faculty.profileImage || ''} />
                <AvatarFallback className="text-2xl">{faculty.name?.charAt(0) || 'U'}</AvatarFallback>
              </Avatar>
              <div className="flex-1">
                <CardTitle className="text-3xl mb-2">{faculty.name}</CardTitle>
                <CardDescription className="text-lg mb-3">
                  {faculty.designation}
                  {faculty.department && ` • ${faculty.department}`}
                </CardDescription>
                <div className="flex items-center space-x-4">
                  <Badge variant="secondary">{faculty.role}</Badge>
                  {faculty.specialization && <Badge variant="outline">{faculty.specialization}</Badge>}
                  <div className="flex items-center space-x-4 text-sm text-slate-600">
                    <span className="flex items-center">
                      <BookOpen className="h-4 w-4 mr-1" />
                      {totalPubs} publications
                    </span>
                    <span className="flex items-center">
                      <TrendingUp className="h-4 w-4 mr-1" />
                      {totalCitations} citations
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex flex-col space-y-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    if (faculty.email) openEmailCompose(faculty.email);
                  }}
                >
                  <Mail className="h-4 w-4 mr-2" />
                  Contact
                </Button>
              </div>
            </div>
          </CardHeader>

          {faculty.bio && (
            <CardContent>
              <h3 className="font-semibold text-slate-900 mb-2">About</h3>
              <p className="text-slate-700 leading-relaxed">{faculty.bio}</p>
            </CardContent>
          )}
        </Card>

        {/* Publications Section */}
        <div>
          <h2 className="text-2xl font-bold text-slate-900 mb-6">Publications</h2>
          {publications.length === 0 ? (
            <div className="text-center py-16">
              <BookOpen className="h-16 w-16 text-slate-300 mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-slate-900 mb-2">No publications yet</h3>
              <p className="text-slate-600">This faculty member hasn't added any publications yet.</p>
            </div>
          ) : (
            <div className="grid gap-6">
              {publications.map((publication) => (
                <Card key={publication.id} className="hover:shadow-lg transition-shadow">
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <CardTitle className="text-xl mb-2">{publication.title}</CardTitle>
                        <CardDescription className="flex items-center space-x-2 text-sm">
                          {publication.authors && <span>{publication.authors}</span>}
                          {publication.journal && (
                            <>
                              <span>•</span>
                              <span>{publication.journal}</span>
                            </>
                          )}
                          {publication.year && (
                            <>
                              <span>•</span>
                              <span>{publication.year}</span>
                            </>
                          )}
                          <span>•</span>
                          <span className="flex items-center">
                            <Calendar className="h-3 w-3 mr-1" />
                            {new Date(publication.createdAt).toLocaleDateString()}
                          </span>
                        </CardDescription>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Badge variant="outline">{publication.citations} citations</Badge>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {publication.hybridSummary && (
                      <div className="mb-4">
                        <h4 className="font-semibold text-slate-900 mb-2">AI Summary</h4>
                        <p className="text-slate-700 leading-relaxed">{publication.hybridSummary}</p>
                      </div>
                    )}
                    {publication.abstract && (
                      <div className="mb-4">
                        <h4 className="font-semibold text-slate-900 mb-2">Abstract</h4>
                        <p className="text-slate-700 leading-relaxed line-clamp-3">{publication.abstract}</p>
                      </div>
                    )}
                    {publication.doi && (
                      <div className="text-sm text-slate-600">
                        <strong>DOI:</strong> {publication.doi}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* Summary Stats */}
        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-6 text-center">
              <div className="text-3xl font-bold text-blue-600 mb-2">{totalPubs}</div>
              <div className="text-slate-600">Total Publications</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 text-center">
              <div className="text-3xl font-bold text-green-600 mb-2">{totalCitations}</div>
              <div className="text-slate-600">Total Citations</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 text-center">
              <div className="text-3xl font-bold text-purple-600 mb-2">{avgCitesPerPaper}</div>
              <div className="text-slate-600">Avg Citations per Paper</div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
