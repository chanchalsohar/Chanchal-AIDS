import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Trash2, X } from 'lucide-react';
import {
  CATEGORIES,
  LOCATIONS,
  type AuthMode,
  type CreateItemPayload,
  type Item,
  type ItemType,
} from '../types';
import { findPossibleMatches, resizeImageToJpeg, todayIsoDate } from '../lib/utils';
import { ItemPhoto } from './ItemPhoto';

interface ReportFormModalProps {
  open: boolean;
  initialType: ItemType;
  authMode: AuthMode;
  allItems: Item[];
  defaultName?: string;
  defaultEmail?: string;
  onClose: () => void;
  onSubmit: (payload: CreateItemPayload) => Promise<boolean>;
  onSelectMatch: (item: Item) => void;
}

export function ReportFormModal({
  open,
  initialType,
  authMode,
  allItems,
  defaultName = '',
  defaultEmail = '',
  onClose,
  onSubmit,
  onSelectMatch,
}: ReportFormModalProps) {
  const [type, setType] = useState<ItemType>(initialType);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [location, setLocation] = useState<string>(LOCATIONS[0]);
  const [date, setDate] = useState(todayIsoDate());
  const [description, setDescription] = useState('');
  const [holding, setHolding] = useState<'with_me' | 'submitted'>('with_me');
  const [place, setPlace] = useState('');
  const [department, setDepartment] = useState('');
  const [name, setName] = useState(defaultName);
  const [email, setEmail] = useState(defaultEmail);
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [code, setCode] = useState('');

  const [photoBase64, setPhotoBase64] = useState('');
  const [photoPreview, setPhotoPreview] = useState('');
  const [resizing, setResizing] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [prevInitialType, setPrevInitialType] = useState(initialType);
  const [prevOpen, setPrevOpen] = useState(open);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setType(initialType);
      setPrevInitialType(initialType);
      if (defaultName && !name) setName(defaultName);
      if (defaultEmail && !email) setEmail(defaultEmail);
      setFormError(null);
    }
  } else if (initialType !== prevInitialType && open) {
    setPrevInitialType(initialType);
    setType(initialType);
  }

  const liveMatches = useMemo(() => {
    if (!title.trim() && !category) return [];
    return findPossibleMatches({ type, category, location, title }, allItems);
  }, [type, category, location, title, allItems]);

  if (!open) return null;

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setResizing(true);
    try {
      const { base64, dataUrl } = await resizeImageToJpeg(file, 800, 0.82);
      setPhotoBase64(base64);
      setPhotoPreview(dataUrl);
    } catch (err) {
      setFormError((err as Error).message || 'Could not process the photo.');
    } finally {
      setResizing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const resetFields = () => {
    setTitle('');
    setDescription('');
    setPlace('');
    setDepartment('');
    setPhone('');
    setPin('');
    setCode('');
    setPhotoBase64('');
    setPhotoPreview('');
    setHolding('with_me');
    setDate(todayIsoDate());
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim() || !description.trim() || !name.trim() || !email.trim() || !date) {
      setFormError('Please fill in all required fields.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (phone.trim() && !/^\d{10}$/.test(phone.trim())) {
      setFormError('Phone number must be exactly 10 digits or left empty.');
      return;
    }
    if (!/^\d{4}$/.test(pin.trim())) {
      setFormError('PIN must be exactly 4 digits.');
      return;
    }
    if (type === 'found') {
      if (!photoBase64) {
        setFormError('A photo is required for found items.');
        return;
      }
      if (holding === 'submitted' && (!place.trim() || !department.trim())) {
        setFormError('Enter both the place and department where you submitted the item.');
        return;
      }
    }
    if (authMode === 'script' && !code.trim()) {
      setFormError('Enter your department campus code.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await onSubmit({
        code: code.trim(),
        type,
        title: title.trim(),
        category,
        description: description.trim(),
        location,
        date,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        pin: pin.trim(),
        image: photoBase64,
        ...(type === 'found'
          ? {
              holding,
              place: holding === 'submitted' ? place.trim() : '',
              department: holding === 'submitted' ? department.trim() : '',
            }
          : {}),
      });
      if (ok) {
        resetFields();
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-form-title"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="glass-modal w-full max-w-2xl max-h-[94vh] md:max-h-[90vh] rounded-t-3xl md:rounded-3xl shadow-[var(--shadow-elevated)] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200/70 shrink-0">
          <h2 id="report-form-title" className="text-lg font-semibold text-ink">
            Report an Item
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close form"
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center text-ink-muted hover:bg-slate-100 cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Lost / Found Toggle */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-2xl" role="radiogroup" aria-label="Report type">
            <button
              type="button"
              role="radio"
              aria-checked={type === 'lost'}
              onClick={() => setType('lost')}
              className={`min-h-[44px] rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                type === 'lost' ? 'bg-lost text-white shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              I Lost an Item
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={type === 'found'}
              onClick={() => setType('found')}
              className={`min-h-[44px] rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                type === 'found' ? 'bg-found text-white shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              I Found an Item
            </button>
          </div>

          {/* Photo upload */}
          <div>
            <label className="block text-sm font-medium text-ink mb-1.5">
              Photo {type === 'found' ? <span className="text-found">*</span> : <span className="text-ink-muted font-normal">(optional)</span>}
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handlePhotoChange(e)}
              className="hidden"
            />
            {photoPreview ? (
              <div className="relative rounded-2xl overflow-hidden aspect-[16/9] bg-slate-100">
                <img src={photoPreview} alt="Selected item preview" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setPhotoBase64('');
                    setPhotoPreview('');
                  }}
                  aria-label="Remove photo"
                  className="absolute top-2.5 right-2.5 min-w-[44px] min-h-[44px] rounded-full bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={resizing}
                className="w-full min-h-[112px] rounded-2xl border-2 border-dashed border-slate-300 hover:border-lost bg-canvas hover:bg-lost-soft/40 flex flex-col items-center justify-center gap-2 text-ink-muted transition-colors cursor-pointer"
              >
                <Camera className="w-6 h-6" aria-hidden="true" />
                <span className="text-sm font-medium">
                  {resizing ? 'Optimizing photo...' : 'Tap to add a photo'}
                </span>
                <span className="text-xs">Automatically resized to max 800px JPEG</span>
              </button>
            )}
          </div>

          {/* Title */}
          <div>
            <label htmlFor="report-title" className="block text-sm font-medium text-ink mb-1.5">
              Item title <span className="text-found">*</span>
            </label>
            <input
              id="report-title"
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={type === 'lost' ? 'e.g. Black Sony wireless earbuds' : 'e.g. Silver water bottle with stickers'}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
            />
          </div>

          {/* Category / Location / Date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="report-category" className="block text-sm font-medium text-ink mb-1.5">
                Category <span className="text-found">*</span>
              </label>
              <select
                id="report-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="report-location" className="block text-sm font-medium text-ink mb-1.5">
                Location <span className="text-found">*</span>
              </label>
              <select
                id="report-location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
              >
                {LOCATIONS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="report-date" className="block text-sm font-medium text-ink mb-1.5">
                Date <span className="text-found">*</span>
              </label>
              <input
                id="report-date"
                type="date"
                required
                value={date}
                max={todayIsoDate()}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40 tabular-nums"
              />
            </div>
          </div>

          {/* Live possible matches preview */}
          {liveMatches.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-lost-soft space-y-2">
              <p className="text-xs font-semibold text-lost-ink">
                Possible matches already posted ({liveMatches.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {liveMatches.map(({ item: m }) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMatch(m)}
                    className="flex items-center gap-2 p-2 rounded-xl bg-white hover:bg-slate-50 text-left cursor-pointer min-h-[52px]"
                  >
                    <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
                      <ItemPhoto src={m.photo} alt={m.title} category={m.category} type={m.type} iconClassName="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-ink truncate">{m.title}</p>
                      <p className="text-[11px] text-ink-muted truncate">{m.location}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Description */}
          <div>
            <label htmlFor="report-desc" className="block text-sm font-medium text-ink mb-1.5">
              Description <span className="text-found">*</span>
            </label>
            <textarea
              id="report-desc"
              rows={3}
              required
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Distinguishing marks, color, brand, case, or where exactly you saw it..."
              className="w-full p-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
            />
          </div>

          {/* Found item holding status */}
          {type === 'found' && (
            <div className="p-4 rounded-2xl bg-found-soft space-y-3">
              <p className="text-sm font-medium text-found-ink">
                Is it with you or submitted somewhere?
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setHolding('with_me')}
                  className={`min-h-[44px] px-4 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                    holding === 'with_me'
                      ? 'bg-found text-white'
                      : 'bg-white text-ink hover:bg-slate-50'
                  }`}
                >
                  It is with me
                </button>
                <button
                  type="button"
                  onClick={() => setHolding('submitted')}
                  className={`min-h-[44px] px-4 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                    holding === 'submitted'
                      ? 'bg-found text-white'
                      : 'bg-white text-ink hover:bg-slate-50'
                  }`}
                >
                  Submitted somewhere
                </button>
              </div>
              {holding === 'submitted' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label htmlFor="report-place" className="block text-xs font-medium text-found-ink mb-1">
                      Place submitted <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="report-place"
                      type="text"
                      required
                      value={place}
                      onChange={(e) => setPlace(e.target.value)}
                      placeholder="e.g. Security Desk, Gate 1"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#f0c7bb] bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-found/40"
                    />
                  </div>
                  <div>
                    <label htmlFor="report-dept" className="block text-xs font-medium text-found-ink mb-1">
                      Department / Office <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="report-dept"
                      type="text"
                      required
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="e.g. Student Affairs"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#f0c7bb] bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-found/40"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Contact details */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <p className="text-xs text-ink-muted">
              Your name, email, and phone number (if provided) will be visible to logged-in students so they can reach you.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="report-name" className="block text-sm font-medium text-ink mb-1.5">
                  Your name <span className="text-found">*</span>
                </label>
                <input
                  id="report-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
                />
              </div>
              <div>
                <label htmlFor="report-email" className="block text-sm font-medium text-ink mb-1.5">
                  Email <span className="text-found">*</span>
                </label>
                <input
                  id="report-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@campus.edu"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
                />
              </div>
              <div>
                <label htmlFor="report-phone" className="block text-sm font-medium text-ink mb-1.5">
                  Phone <span className="text-ink-muted font-normal">(optional, 10 digits)</span>
                </label>
                <input
                  id="report-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9876543210"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-lost/40"
                />
              </div>
              <div>
                <label htmlFor="report-pin" className="block text-sm font-medium text-ink mb-1.5">
                  4-digit PIN <span className="text-found">*</span>
                </label>
                <input
                  id="report-pin"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Remember to mark returned"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm tracking-widest tabular-nums focus:outline-none focus:ring-2 focus:ring-lost/40"
                />
              </div>
            </div>
          </div>

          {/* Campus code at the end */}
          <div>
            <label htmlFor="report-code" className="block text-sm font-medium text-ink mb-1.5">
              Campus code{' '}
              {authMode === 'script' ? (
                <span className="text-found">*</span>
              ) : (
                <span className="text-ink-muted font-normal">(optional for personal Google Sheet)</span>
              )}
            </label>
            <input
              id="report-code"
              type="text"
              required={authMode === 'script'}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Enter department campus code"
              autoComplete="off"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
            />
          </div>

          {formError && (
            <div className="px-4 py-3 rounded-2xl bg-red-50 text-red-700 text-sm" role="alert">
              {formError}
            </div>
          )}

          {/* Submit bar */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[48px] px-5 rounded-xl bg-slate-100 hover:bg-slate-200 text-ink text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || resizing}
              className={`min-h-[48px] px-6 rounded-xl text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                type === 'lost' ? 'bg-lost hover:bg-lost-hover' : 'bg-found hover:bg-found-hover'
              }`}
            >
              {submitting ? 'Submitting...' : type === 'lost' ? 'Post lost report' : 'Post found report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
