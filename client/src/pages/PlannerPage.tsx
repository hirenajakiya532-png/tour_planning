import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Share2, MapPin, Calendar, Users, IndianRupee } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { addDaysIso, formatDate, formatInr } from '../lib/utils';
import { RouteMap } from '../components/maps/RouteMap';

interface ItineraryItem {
  id: string;
  day_number: number;
  item_type: string;
  title: string;
  location_name: string;
  latitude: number | null;
  longitude: number | null;
  estimated_inr: number;
  scheduled_time: string | null;
}

interface Itinerary {
  id: string;
  title: string;
  start_date: string;
  end_date: string;
  travelers: number;
  estimated_cost_inr: number;
  share_token: string;
  is_public: boolean;
  items: ItineraryItem[];
}

export function PlannerPage() {
  const { user, notify } = useAuth();
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(addDaysIso(10));
  const [endDate, setEndDate] = useState(addDaysIso(13));
  const [travelers, setTravelers] = useState(2);

  // New stop fields
  const [stopDay, setStopDay] = useState(1);
  const [stopType, setStopType] = useState<'ATTRACTION' | 'HOTEL' | 'RESTAURANT' | 'ACTIVITY' | 'TRANSPORT'>('ATTRACTION');
  const [stopTitle, setStopTitle] = useState('');
  const [stopLoc, setStopLoc] = useState('');
  const [stopLat, setStopLat] = useState('15.4909');
  const [stopLng, setStopLng] = useState('73.8278');
  const [stopCost, setStopCost] = useState('1000');

  const itinsQ = useQuery({
    queryKey: ['itineraries'],
    queryFn: () => api.get<{ itineraries: Itinerary[] }>('/itineraries'),
    enabled: Boolean(user),
  });

  const createItin = useMutation({
    mutationFn: () =>
      api.post<{ itinerary: Itinerary }>('/itineraries', {
        title,
        startDate,
        endDate,
        travelers,
        isPublic: true,
      }),
    onSuccess: (res) => {
      setTitle('');
      setSelectedId(res.itinerary.id);
      qc.invalidateQueries({ queryKey: ['itineraries'] });
      notify('Travel plan created!', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Error creating plan', 'warning'),
  });

  const deleteItin = useMutation({
    mutationFn: (id: string) => api.delete(`/itineraries/${id}`),
    onSuccess: () => {
      setSelectedId('');
      qc.invalidateQueries({ queryKey: ['itineraries'] });
      notify('Travel plan deleted', 'info');
    },
  });

  const addItem = useMutation({
    mutationFn: (itinId: string) =>
      api.post(`/itineraries/${itinId}/items`, {
        dayNumber: stopDay,
        itemType: stopType,
        title: stopTitle,
        locationName: stopLoc,
        latitude: Number(stopLat) || null,
        longitude: Number(stopLng) || null,
        estimatedInr: Math.max(0, Number(stopCost) || 0),
      }),
    onSuccess: () => {
      setStopTitle('');
      setStopLoc('');
      qc.invalidateQueries({ queryKey: ['itineraries'] });
      notify('Stop added to itinerary & cost updated', 'success');
    },
  });

  const deleteItem = useMutation({
    mutationFn: ({ itinId, itemId }: { itinId: string; itemId: string }) =>
      api.delete(`/itineraries/${itinId}/items/${itemId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['itineraries'] }),
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <MapPin className="mx-auto h-10 w-10 text-sky-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold text-navy-900 dark:text-white">
            Sign in to Build & Save Custom Itineraries
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Plan multi-day trips, plot route polylines on an interactive map, track estimated budgets, and share links.
          </p>
          <Link to="/login" className="btn-accent mt-6">Sign In to Trip Planner</Link>
        </div>
      </div>
    );
  }

  const itins = itinsQ.data?.itineraries || [];
  const active = itins.find((i) => i.id === selectedId) || itins[0] || null;
  const mapPts = (active?.items || [])
    .filter((i) => i.latitude && i.longitude)
    .map((i) => ({
      id: i.id,
      label: i.title,
      subtitle: `${i.location_name} · ₹${i.estimated_inr}`,
      lat: Number(i.latitude),
      lng: Number(i.longitude),
      day: i.day_number,
    }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">Smart Planner</span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white">
            Custom Trip & Route Planner
          </h1>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        {/* Sidebar: Saved Plans + Create Form */}
        <div className="lg:col-span-4 space-y-6">
          <div className="card-surface p-5">
            <h2 className="font-display font-bold text-navy-900 dark:text-white">Create New Trip Plan</h2>
            <div className="mt-4 space-y-3">
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="input-field" placeholder="e.g. Rajasthan Winter Roadtrip" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-field text-xs" />
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-field text-xs" />
              </div>
              <input type="number" min={1} max={30} value={travelers} onChange={(e) => setTravelers(Number(e.target.value))} className="input-field" placeholder="Travelers" />
              <button
                onClick={() => createItin.mutate()}
                disabled={!title.trim() || createItin.isPending}
                className="btn-accent w-full"
              >
                <Plus className="h-4 w-4" /> Save Travel Plan
              </button>
            </div>
          </div>

          <div className="card-surface p-5">
            <h2 className="font-display font-bold text-navy-900 dark:text-white mb-3">Saved Itineraries ({itins.length})</h2>
            <div className="space-y-2">
              {itins.map((it) => (
                <button
                  key={it.id}
                  onClick={() => setSelectedId(it.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-all ${
                    active?.id === it.id
                      ? 'border-sky-500 bg-sky-50/70 dark:bg-navy-800'
                      : 'border-slate-200 hover:border-sky-300 dark:border-navy-700'
                  }`}
                >
                  <div className="font-semibold text-sm text-navy-900 dark:text-white">{it.title}</div>
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                    <span>{formatDate(it.start_date)}</span>
                    <span className="font-bold text-orange-600">{formatInr(it.estimated_cost_inr)}</span>
                  </div>
                </button>
              ))}
              {itins.length === 0 && <p className="text-xs text-slate-400">No saved plans yet. Create one above!</p>}
            </div>
          </div>
        </div>

        {/* Main Active Itinerary + Route Map */}
        <div className="lg:col-span-8 space-y-6">
          {active ? (
            <>
              <div className="card-surface p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">
                      {active.title}
                    </h2>
                    <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">
                      <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5 text-sky-500" /> {formatDate(active.start_date)} → {formatDate(active.end_date)}</span>
                      <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5 text-sky-500" /> {active.travelers} travelers</span>
                      <span className="flex items-center gap-1 font-bold text-emerald-600"><IndianRupee className="h-3.5 w-3.5" /> Est. {formatInr(active.estimated_cost_inr)}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}/api/itineraries/shared/${active.share_token}`);
                        notify('Public share API link copied!', 'success');
                      }}
                      className="btn-secondary !py-2 !text-xs"
                    >
                      <Share2 className="h-3.5 w-3.5" /> Share
                    </button>
                    <button
                      onClick={() => deleteItin.mutate(active.id)}
                      className="btn-secondary !py-2 !text-xs text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-5">
                  <RouteMap points={mapPts} drawRoute height="320px" />
                </div>

                <div className="mt-6 space-y-3">
                  {active.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 dark:border-navy-700"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="shrink-0 rounded-lg bg-navy-900 px-2.5 py-1 text-xs font-bold text-white dark:bg-sky-500 dark:text-navy-950">
                          Day {item.day_number}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-navy-900 dark:text-white truncate">{item.title}</div>
                          <div className="text-xs text-slate-500 truncate">
                            {item.item_type} · {item.location_name}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold text-navy-900 dark:text-sky-300">
                          {formatInr(item.estimated_inr)}
                        </span>
                        <button
                          onClick={() => deleteItem.mutate({ itinId: active.id, itemId: item.id })}
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add Stop Form */}
                <div className="mt-6 rounded-2xl bg-slate-50 p-4 dark:bg-navy-950">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                    Add Activity / Stop to Route
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-6">
                    <input type="number" min={1} value={stopDay} onChange={(e) => setStopDay(Number(e.target.value))} className="input-field sm:col-span-1 text-xs" placeholder="Day" />
                    <select value={stopType} onChange={(e) => setStopType(e.target.value as typeof stopType)} className="input-field sm:col-span-2 text-xs">
                      <option value="ATTRACTION">Attraction</option>
                      <option value="HOTEL">Hotel</option>
                      <option value="RESTAURANT">Restaurant</option>
                      <option value="ACTIVITY">Activity</option>
                      <option value="TRANSPORT">Transport</option>
                    </select>
                    <input value={stopTitle} onChange={(e) => setStopTitle(e.target.value)} className="input-field sm:col-span-3 text-xs" placeholder="Stop title (e.g. Amber Fort)" />
                    <input value={stopLoc} onChange={(e) => setStopLoc(e.target.value)} className="input-field sm:col-span-2 text-xs" placeholder="Location name" />
                    <input value={stopLat} onChange={(e) => setStopLat(e.target.value)} className="input-field sm:col-span-1 text-xs font-mono" placeholder="Lat" />
                    <input value={stopLng} onChange={(e) => setStopLng(e.target.value)} className="input-field sm:col-span-1 text-xs font-mono" placeholder="Lng" />
                    <input value={stopCost} onChange={(e) => setStopCost(e.target.value)} className="input-field sm:col-span-1 text-xs" placeholder="Est ₹" />
                    <button
                      onClick={() => addItem.mutate(active.id)}
                      disabled={!stopTitle.trim() || !stopLoc.trim() || addItem.isPending}
                      className="btn-primary sm:col-span-1 !text-xs"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="card-surface p-12 text-center text-slate-500">
              Create your first itinerary on the left to start planning routes!
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
