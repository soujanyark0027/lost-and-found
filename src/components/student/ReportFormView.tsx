import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Lock, Upload } from 'lucide-react';
import { CAMPUS_LOCATIONS, ITEM_CATEGORIES } from '../../../shared/constants.ts';
import { ApiClientError, apiUpload } from '../../lib/api.ts';
import type { ReportSummary } from '../../types/api.ts';
import { AccessibleTooltip } from '../ui/AccessibleTooltip.tsx';

interface ReportFormViewProps {
  reportType: 'LOST' | 'FOUND';
  onSubmitted: (report: ReportSummary) => void;
  onCancel: () => void;
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function ReportFormView({ reportType, onSubmitted, onCancel }: ReportFormViewProps) {
  const isLost = reportType === 'LOST';

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [colour, setColour] = useState('');
  const [locationChoice, setLocationChoice] = useState<string>(CAMPUS_LOCATIONS[0]);
  const [customLocation, setCustomLocation] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [approximateTime, setApproximateTime] = useState('');
  const [privateFeatures, setPrivateFeatures] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.image;
      return next;
    });

    if (!file) {
      setImageFile(null);
      setImagePreviewUrl(null);
      return;
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      setFieldErrors((prev) => ({
        ...prev,
        image: 'Only JPEG, PNG, or WebP images are allowed.',
      }));
      e.target.value = '';
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        image: 'Image file size must not exceed 5 MB.',
      }));
      e.target.value = '';
      return;
    }

    setImageFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImagePreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const resolvedLocation =
      locationChoice === 'Other Campus Area' ? customLocation.trim() : locationChoice;

    const errs: Record<string, string> = {};
    if (itemName.trim().length < 2) errs.itemName = 'Enter the item name (minimum 2 characters).';
    if (description.trim().length < 10) {
      errs.description = 'Provide a clear physical description (minimum 10 characters).';
    }
    if (colour.trim().length < 2) errs.colour = 'Specify the primary colour of the item.';
    if (resolvedLocation.length < 2) errs.location = 'Specify the campus location.';
    if (!date) errs.date = 'Select the incident date.';
    if (privateFeatures.trim().length < 4) {
      errs.privateDistinguishingFeatures = isLost
        ? 'Enter private distinguishing features (used later to verify ownership).'
        : 'Enter private observations to assist administrator verification.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('reportType', reportType);
      formData.append('itemName', itemName.trim());
      formData.append('category', category);
      formData.append('description', description.trim());
      formData.append('colour', colour.trim());
      formData.append('location', resolvedLocation);
      formData.append('date', date);
      if (approximateTime.trim()) {
        formData.append('approximateTime', approximateTime.trim());
      }
      formData.append('privateDistinguishingFeatures', privateFeatures.trim());
      if (imageFile) {
        formData.append('image', imageFile);
      }

      const res = await apiUpload<{ message: string; report: ReportSummary }>(
        '/api/reports',
        formData
      );
      setSuccessMsg(res.message);
      onSubmitted(res.report);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setErrorMsg('Failed to submit report. Please verify your entries and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          {isLost ? 'Report a Lost Item' : 'Report a Found Item'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {isLost
            ? 'Your report is stored privately. Our backend AI engine automatically checks for potential matches against found reports.'
            : 'Your found report is never publicly listed. You will only be notified privately if a matching lost report is detected.'}
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="mb-6 flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-6 rounded-lg border border-slate-200 bg-white p-6 sm:p-8"
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="report-item-name" className="block text-sm font-medium text-slate-800">
              Item Name <span className="text-red-700">*</span>
            </label>
            <input
              id="report-item-name"
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              aria-invalid={Boolean(fieldErrors.itemName)}
              placeholder={isLost ? 'e.g., Black Leather Bifold Wallet' : 'e.g., Black Wallet'}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
            {fieldErrors.itemName && (
              <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.itemName}</p>
            )}
          </div>

          <div>
            <label htmlFor="report-category" className="block text-sm font-medium text-slate-800">
              Item Category <span className="text-red-700">*</span>
            </label>
            <select
              id="report-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            >
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="report-description" className="block text-sm font-medium text-slate-800">
            Physical Description <span className="text-red-700">*</span>
          </label>
          <p className="mt-0.5 text-xs text-slate-500">
            Describe size, material, brand, or visible exterior characteristics. Do not include
            private verification secrets here.
          </p>
          <textarea
            id="report-description"
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            aria-invalid={Boolean(fieldErrors.description)}
            placeholder="Describe exterior shape, material, size, and general appearance..."
            className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
          {fieldErrors.description && (
            <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.description}</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="report-colour" className="block text-sm font-medium text-slate-800">
              Primary Colour <span className="text-red-700">*</span>
            </label>
            <input
              id="report-colour"
              type="text"
              required
              value={colour}
              onChange={(e) => setColour(e.target.value)}
              aria-invalid={Boolean(fieldErrors.colour)}
              placeholder="e.g., Black, Navy Blue, Silver"
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
            {fieldErrors.colour && (
              <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.colour}</p>
            )}
          </div>

          <div>
            <label htmlFor="report-location" className="block text-sm font-medium text-slate-800">
              {isLost ? 'Last Seen Campus Location' : 'Campus Location Found'}{' '}
              <span className="text-red-700">*</span>
            </label>
            <select
              id="report-location"
              value={locationChoice}
              onChange={(e) => setLocationChoice(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            >
              {CAMPUS_LOCATIONS.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
            {locationChoice === 'Other Campus Area' && (
              <div className="mt-2">
                <label htmlFor="report-custom-location" className="block text-xs font-medium text-slate-700">
                  Specify Campus Area
                </label>
                <input
                  id="report-custom-location"
                  type="text"
                  value={customLocation}
                  onChange={(e) => setCustomLocation(e.target.value)}
                  placeholder="Enter building or area name"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>
            )}
            {fieldErrors.location && (
              <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.location}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="report-date" className="block text-sm font-medium text-slate-800">
              {isLost ? 'Date Lost' : 'Date Found'} <span className="text-red-700">*</span>
            </label>
            <input
              id="report-date"
              type="date"
              required
              max={new Date().toISOString().slice(0, 10)}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-invalid={Boolean(fieldErrors.date)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
            {fieldErrors.date && (
              <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.date}</p>
            )}
          </div>

          <div>
            <label htmlFor="report-time" className="block text-sm font-medium text-slate-800">
              Approximate Time (Optional)
            </label>
            <input
              id="report-time"
              type="text"
              value={approximateTime}
              onChange={(e) => setApproximateTime(e.target.value)}
              placeholder="e.g., 2:30 PM or Afternoon"
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>
        </div>

        {/* Private Verification Field */}
        <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="report-private-features"
              className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"
            >
              <Lock className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <span>
                {isLost
                  ? 'Distinguishing Features (Private Verification Information)'
                  : 'Additional Private Observations'}
              </span>
              <span className="text-red-700">*</span>
            </label>
            <AccessibleTooltip content="Strictly hidden from other students and public outputs. Used only by backend verification and authorized campus administrators.">
              <button
                type="button"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 underline underline-offset-4"
              >
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Privacy Policy</span>
              </button>
            </AccessibleTooltip>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {isLost
              ? 'Include hidden details only the owner knows (e.g., contents inside wallet, engraved initials, sticker under case, lockscreen note). Never shown to other students.'
              : 'Note specific private details visible on the found item (e.g., card initials, unique scratch, item inside pocket). Never shared with claimants.'}
          </p>
          <textarea
            id="report-private-features"
            rows={3}
            required
            value={privateFeatures}
            onChange={(e) => setPrivateFeatures(e.target.value)}
            aria-invalid={Boolean(fieldErrors.privateDistinguishingFeatures)}
            placeholder={
              isLost
                ? 'e.g., Contains a blue transit card, library receipt, and small scratch near the clasp...'
                : 'e.g., Has a silver zipper pull, transit pass inside pocket, small scuff on corner...'
            }
            className="mt-2 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
          {fieldErrors.privateDistinguishingFeatures && (
            <p className="mt-1 text-xs font-medium text-red-700">
              {fieldErrors.privateDistinguishingFeatures}
            </p>
          )}
        </div>

        {/* Private Image Upload */}
        <div>
          <label htmlFor="report-image" className="block text-sm font-medium text-slate-800">
            Item Photograph (Optional · Max 5 MB · JPEG, PNG, WebP)
          </label>
          <p className="mt-0.5 text-xs text-slate-500">
            Uploaded photographs are stripped of EXIF GPS data, stored privately, and never placed
            in any public gallery.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-4">
            <label
              htmlFor="report-image"
              className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4 text-slate-600" aria-hidden="true" />
              <span>{imageFile ? 'Change Image' : 'Choose Image File'}</span>
            </label>
            <input
              id="report-image"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="sr-only"
            />
            {imageFile && (
              <div className="flex items-center gap-3 text-xs text-slate-600">
                <span className="font-medium text-slate-800">{imageFile.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setImageFile(null);
                    setImagePreviewUrl(null);
                  }}
                  className="font-medium text-red-700 hover:underline"
                >
                  Remove Image
                </button>
              </div>
            )}
          </div>
          {fieldErrors.image && (
            <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.image}</p>
          )}
          {imagePreviewUrl && (
            <div className="mt-3">
              <img
                src={imagePreviewUrl}
                alt="Preview of uploaded item photograph"
                className="h-32 w-32 rounded-md border border-slate-200 object-cover"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {submitting
              ? 'Submitting & Running Match Check...'
              : isLost
                ? 'Submit Lost Report'
                : 'Submit Found Report'}
          </button>
        </div>
      </form>
    </div>
  );
}
