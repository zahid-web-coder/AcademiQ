'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Brain, TrendingUp, Award, Medal, Trophy } from 'lucide-react';
import { callBackend } from '@/lib/backendAPI';
import { useRouter } from 'next/navigation';

export default function Rankings() {
  const [user, setUser] = useState(null);
  const [ranking, setRanking] = useState([]);
  const [weights, setWeights] = useState({ publications: 0.3, citations: 0.3, hIndex: 0.2, feedback: 0.2 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const router = useRouter();

  const getFacultyId = useCallback((facultyMember) => {
    return (
      facultyMember?.facultyId ||
      facultyMember?.faculty_id ||
      facultyMember?.id ||
      null
    );
  }, []);

  const fetchRankings = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const data = await callBackend('/ranking', 'GET');

      if (data && data.ok !== false) {
        const rankingList = Array.isArray(data.ranking)
          ? data.ranking
          : data.ranking
          ? [data.ranking]
          : [];

        // Prefer rank order if present; fallback to score
        const sorted = [...rankingList].sort((a, b) => {
          const ar = Number(a?.rank ?? 0);
          const br = Number(b?.rank ?? 0);
          if (ar && br) return ar - br;
          return Number(b?.score ?? 0) - Number(a?.score ?? 0);
        });

        setRanking(sorted);

        // Extract weights if provided by backend
        const w = data?.scoreBreakdown?.weights || data?.weights || null;
        if (w && typeof w === 'object') {
          const normalize = (val) => {
            if (val == null) return 0;
            const n = Number(val);
            if (!isFinite(n)) return 0;
            // Accept either 0-1 or 0-100 inputs
            return n > 1 ? n / 100 : n;
          };
          setWeights({
            publications: normalize(w.publications ?? w.pubs ?? w.publication),
            citations: normalize(w.citations ?? w.cites ?? w.citation),
            hIndex: normalize(w.hIndex ?? w.hindex ?? w.h_index),
            feedback: normalize(w.feedback ?? w.fb ?? w.sentiment),
          });
        }
      } else {
        setError('Failed to load rankings');
        setRanking([]);
      }
    } catch (error) {
      console.error('Error fetching rankings:', error);
      setError('Failed to load rankings');
      setRanking([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('token');
    const userData = localStorage.getItem('user');

    if (!token || !userData) {
      router.push('/auth/signin');
      return;
    }

    const parsedUser = JSON.parse(userData);
    setUser(parsedUser);
    fetchRankings();
  }, [router, fetchRankings]);

  const getRankIcon = (rank) => {
    if (rank === 1) return <Trophy className="h-6 w-6 text-yellow-500" />;
    if (rank === 2) return <Medal className="h-6 w-6 text-gray-400" />;
    if (rank === 3) return <Award className="h-6 w-6 text-amber-600" />;
    return <span className="text-lg font-bold text-slate-600">#{rank}</span>;
  };

  const getRankBadgeColor = (rank) => {
    if (rank === 1) return 'bg-yellow-100 text-yellow-800 border-yellow-200';
    if (rank === 2) return 'bg-gray-100 text-gray-800 border-gray-200';
    if (rank === 3) return 'bg-amber-100 text-amber-800 border-amber-200';
    return 'bg-slate-100 text-slate-800 border-slate-200';
  };

  const top1 = useMemo(() => ranking.find((r) => Number(r?.rank) === 1) || ranking[0] || null, [ranking]);
  const top2 = useMemo(() => ranking.find((r) => Number(r?.rank) === 2) || ranking[1] || null, [ranking]);
  const top3 = useMemo(() => ranking.find((r) => Number(r?.rank) === 3) || ranking[2] || null, [ranking]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="container mx-auto px-4 py-8 flex items-center justify-center h-64">
          <div className="text-center">
            <Brain className="h-12 w-12 text-blue-600 animate-pulse mx-auto mb-4" />
            <p className="text-gray-600">Loading rankings...</p>
          </div>
        </div>
      </div>
    );
  }

  const renderPodiumCard = (member, rank, variant = 'default') => {
    const facultyId = getFacultyId(member);

    const isGold = rank === 1;
    const cardClass =
      variant === 'gold'
        ? 'relative overflow-hidden border-2 border-yellow-300 shadow-lg'
        : 'relative overflow-hidden';

    const avatarClass =
      variant === 'gold'
        ? 'h-24 w-24 mx-auto mb-4'
        : 'h-20 w-20 mx-auto mb-4';

    const fallbackClass =
      variant === 'gold'
        ? 'text-3xl bg-yellow-100 text-yellow-800'
        : 'text-2xl';

    const titleClass = variant === 'gold' ? 'text-2xl' : 'text-xl';

    return (
      <Card className={cardClass}>
        <div className="absolute top-4 right-4">{getRankIcon(rank)}</div>

        <CardHeader className="text-center">
          <Avatar className={avatarClass}>
            <AvatarImage src="" />
            <AvatarFallback className={fallbackClass}>
              {member?.name?.charAt(0) || 'U'}
            </AvatarFallback>
          </Avatar>

          <CardTitle className={titleClass}>{member?.name || 'Unknown'}</CardTitle>
          <CardDescription>{member?.department || ''}</CardDescription>

          <Badge className={getRankBadgeColor(rank)}>
            {rank === 1 ? '🏆 Gold' : rank === 2 ? 'Silver' : 'Bronze'}
          </Badge>
        </CardHeader>

        <CardContent className="text-center">
          <div className={isGold ? 'text-3xl font-bold text-yellow-600 mb-2' : 'text-2xl font-bold text-gray-900 mb-2'}>
            {Number(member?.score ?? 0).toFixed(2)} pts
          </div>

          {facultyId && (
            <Link href={`/faculty/${encodeURIComponent(String(facultyId))}`}>
              <Button variant="outline" size="sm" className="mt-2">
                View Profile
              </Button>
            </Link>
          )}
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Faculty Rankings</h1>
          <p className="text-gray-600">Recognizing excellence in research and academic contributions</p>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-800">
            {error}
          </div>
        )}

        {/* Top 3 Podium */}
        {ranking.length >= 3 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            {/* 2nd */}
            {renderPodiumCard(top2, 2)}
            {/* 1st */}
            {renderPodiumCard(top1, 1, 'gold')}
            {/* 3rd */}
            {renderPodiumCard(top3, 3)}
          </div>
        )}

        {/* Complete Rankings List */}
        <Card>
          <CardHeader>
            <CardTitle>Complete Rankings</CardTitle>
            <CardDescription>Score based on publications, citations, h-index, and feedback (normalized)</CardDescription>
          </CardHeader>
          <CardContent>
            {ranking.length === 0 ? (
              <div className="text-center py-8">
                <TrendingUp className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-gray-900 mb-2">No rankings available</h3>
                <p className="text-gray-600">Check back later for updated rankings.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {ranking.map((facultyMember, index) => {
                  const facultyId = getFacultyId(facultyMember);
                  const rank = Number(facultyMember?.rank ?? index + 1);

                  const key = facultyId || `${facultyMember?.name || 'faculty'}-${index}`;

                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between p-4 rounded-lg border hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex items-center space-x-4">
                        <div className="flex items-center justify-center w-12 h-12">
                          {rank <= 3 ? getRankIcon(rank) : (
                            <span className="text-lg font-bold text-gray-600">#{rank}</span>
                          )}
                        </div>

                        <Avatar className="h-12 w-12">
                          <AvatarImage src="" />
                          <AvatarFallback>{facultyMember?.name?.charAt(0) || 'U'}</AvatarFallback>
                        </Avatar>

                        <div>
                          <h3 className="font-semibold text-gray-900">{facultyMember?.name || 'Unknown'}</h3>
                          <p className="text-sm text-gray-600">{facultyMember?.department || 'No department'}</p>
                        </div>
                      </div>

                      <div className="flex items-center space-x-6">
                        <div className="text-right">
                          <div className="font-bold text-lg text-gray-900">
                            {Number(facultyMember?.score ?? 0).toFixed(2)} pts
                          </div>
                        </div>

                        {facultyId && (
                          <Link href={`/faculty/${encodeURIComponent(String(facultyId))}`}>
                            <Button variant="outline" size="sm">
                              View Profile
                            </Button>
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Ranking Methodology */}
        <Card className="mt-8">
          <CardHeader>
            <CardTitle>Ranking Methodology</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <h4 className="font-semibold mb-2">Overall Score Calculation</h4>
                <p className="text-sm text-gray-600 mb-2">
                  Each metric is normalized (0–1) using the maximum value across all faculty, then weighted:
                </p>
                <ul className="text-sm text-gray-600 space-y-1">
                  <li>• Publications (count): {Math.round((weights.publications ?? 0.3) * 100)}%</li>
                  <li>• Citations (total): {Math.round((weights.citations ?? 0.3) * 100)}%</li>
                  <li>• h-index (impact): {Math.round((weights.hIndex ?? 0.2) * 100)}%</li>
                  <li>• Feedback (sentiment): {Math.round((weights.feedback ?? 0.2) * 100)}%</li>
                </ul>
              </div>

              <div>
                <h4 className="font-semibold mb-2">What “Normalized” Means</h4>
                <p className="text-sm text-gray-600">
                  If the top faculty has 50 publications, a faculty with 25 gets a publication score of 25/50 = 0.5
                  (before weighting). Same idea for citations and h-index.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
