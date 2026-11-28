import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../../api/api.js';
import Message from '../../components/Message.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import Alternatives from './Alternatives.jsx';
import SeriesOptions from './SeriesOptions.jsx';
import { inputToIso, isoToInput, showCairoDateTime } from '../../utils/cairoDates.js';

const EMPTY_FORM = { title: '', description: '', location: '', startsAt: '', endsAt: '', capacity: '', categoryId: '' };
const DEFAULT_REPEAT = { enabled: false, frequency: 'WEEKLY', interval: '1', count: '4', onClash: 'reject' };
const MAX_POSTER_BYTES = 2 * 1024 * 1024;
const POSTER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

async function uploadPoster(eventId, file) {
  const formData = new FormData();
  formData.append('image', file);
  const data = await apiRequest('/events/' + eventId + '/image', { method: 'POST', formData: formData });
  return data.event;
}

function eventToForm(event) {
  return {
    title: event.title,
    description: event.description,
    location: event.location,
    startsAt: isoToInput(event.startsAt),
    endsAt: isoToInput(event.endsAt),
    capacity: event.capacity ? String(event.capacity) : '',
    categoryId: String(event.categoryId),
  };
}

function formToBody(form) {
  return {
    title: form.title,
    description: form.description,
    location: form.location,
    startsAt: inputToIso(form.startsAt),
    endsAt: inputToIso(form.endsAt),
    categoryId: Number(form.categoryId),
    capacity: form.capacity === '' ? null : Number(form.capacity),
  };
}

function placeAndTime(form) {
  return { location: form.location, startsAt: inputToIso(form.startsAt), endsAt: inputToIso(form.endsAt) };
}

function repeatToBody(repeat) {
  return { frequency: repeat.frequency, interval: Number(repeat.interval), count: Number(repeat.count) };
}

export default function EventForm() {
  const { id } = useParams();
  const editing = id !== undefined;
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY_FORM);
  const [categories, setCategories] = useState([]);
  const [repeat, setRepeat] = useState(DEFAULT_REPEAT);
  const [clash, setClash] = useState(null);
  const [seriesDates, setSeriesDates] = useState(null);
  const [message, setMessage] = useState({ type: 'info', text: '' });
  const [locked, setLocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [poster, setPoster] = useState(null);
  const [posterPreview, setPosterPreview] = useState('');
  const [currentPoster, setCurrentPoster] = useState('');

  useEffect(function () {
    return function () {
      if (posterPreview) {
        URL.revokeObjectURL(posterPreview);
      }
    };
  }, [posterPreview]);

  useEffect(function () {
    async function loadPage() {
      try {
        const categoryData = await apiRequest('/events/categories');
        setCategories(categoryData.categories);
        if (editing) {
          const eventData = await apiRequest('/events/' + id);
          setForm(eventToForm(eventData.event));
          setStatus(eventData.event.status);
          setCurrentPoster(eventData.event.imageUrl || '');
          if (eventData.event.status !== 'PENDING' && eventData.event.status !== 'REJECTED') {
            setLocked(true);
            setMessage({ type: 'info', text: 'This event is ' + eventData.event.status.toLowerCase() + ' and cannot be edited.' });
          }
        }
      } catch (error) {
        setMessage({ type: 'error', text: error.message });
      }
    }
    loadPage();
  }, [editing, id]);

  function updateField(name, value) {
    setForm({ ...form, [name]: value });
    setClash(null);
    setSeriesDates(null);
  }

  function showError(error) {
    if (error.data && error.data.clashes) {
      setClash({ clashes: error.data.clashes, alternatives: error.data.alternatives });
    }
    if (error.data && error.data.clashingDates) {
      setSeriesDates(error.data.clashingDates);
    }
    setMessage({ type: 'error', text: error.message });
  }

  async function handleCheck() {
    setClash(null);
    try {
      const body = placeAndTime(form);
      if (editing) {
        body.ignoreEventId = Number(id);
      }
      const result = await apiRequest('/events/check', { method: 'POST', body: body });
      if (result.free) {
        setMessage({ type: 'success', text: form.location + ' is free at that time.' });
        return;
      }
      setClash({ clashes: result.clashes, alternatives: result.alternatives });
      setMessage({ type: 'error', text: 'This place is already booked at that time.' });
    } catch (error) {
      showError(error);
    }
  }

  async function handleSeriesPreview() {
    try {
      const body = { ...placeAndTime(form), ...repeatToBody(repeat) };
      const result = await apiRequest('/events/series/preview', { method: 'POST', body: body });
      setSeriesDates(result.dates);
      setMessage({ type: 'info', text: result.freeCount + ' dates are free, ' + result.clashCount + ' are booked.' });
    } catch (error) {
      showError(error);
    }
  }

  function handlePosterChosen(inputEvent) {
    const file = inputEvent.target.files[0];
    inputEvent.target.value = '';
    if (!file) {
      return;
    }
    if (!POSTER_TYPES.includes(file.type)) {
      setMessage({ type: 'error', text: 'The poster must be a JPEG, PNG or WebP image' });
      return;
    }
    if (file.size > MAX_POSTER_BYTES) {
      setMessage({ type: 'error', text: 'The poster can be at most 2 MB' });
      return;
    }
    setPoster(file);
    setPosterPreview(URL.createObjectURL(file));
  }

  function clearPoster() {
    setPoster(null);
    setPosterPreview('');
  }

  async function uploadPosterTo(eventIds) {
    if (!poster) {
      return '';
    }
    try {
      for (const eventId of eventIds) {
        await uploadPoster(eventId, poster);
      }
      return '';
    } catch (error) {
      return ' The poster was not saved (' + error.message + '). You can add it from My events.';
    }
  }

  async function saveChanges() {
    const data = await apiRequest('/events/' + id, { method: 'PATCH', body: formToBody(form) });
    setForm(eventToForm(data.event));
    setStatus(data.event.status);
    const posterNote = await uploadPosterTo([data.event.id]);
    if (poster && !posterNote) {
      const refreshed = await apiRequest('/events/' + id);
      setCurrentPoster(refreshed.event.imageUrl || '');
      clearPoster();
    }
    setMessage({ type: posterNote ? 'error' : 'success', text: 'Changes saved. The event is waiting for approval.' + posterNote });
  }

  async function createNewEvent() {
    const body = formToBody(form);
    if (repeat.enabled) {
      const seriesBody = { ...body, ...repeatToBody(repeat), onClash: repeat.onClash };
      const result = await apiRequest('/events/series', { method: 'POST', body: seriesBody });
      const posterNote = await uploadPosterTo(result.created.map((event) => event.id));
      return result.created.length + ' events created, ' + result.skipped.length + ' dates skipped.' + posterNote;
    }
    const data = await apiRequest('/events', { method: 'POST', body: body });
    const posterNote = await uploadPosterTo([data.event.id]);
    return 'Event created. It is waiting for approval.' + posterNote;
  }

  async function handleSubmit(formEvent) {
    formEvent.preventDefault();
    setSaving(true);
    setClash(null);
    try {
      if (editing) {
        await saveChanges();
      } else {
        const successText = await createNewEvent();
        navigate('/organizer', { state: { message: successText } });
      }
    } catch (error) {
      showError(error);
    }
    setSaving(false);
  }

  function pickSlot(slot) {
    setForm({ ...form, startsAt: isoToInput(slot.startsAt), endsAt: isoToInput(slot.endsAt) });
    setClash(null);
    setMessage({ type: 'info', text: 'Time changed to ' + showCairoDateTime(slot.startsAt) + '. You can save now.' });
  }

  function handleRepeatChange(newRepeat) {
    setRepeat(newRepeat);
    setSeriesDates(null);
  }

  function submitLabel() {
    if (saving) {
      return 'Saving...';
    }
    if (editing) {
      return 'Save changes';
    }
    if (repeat.enabled) {
      return 'Create series';
    }
    return 'Create event';
  }

  return (
    <section className="card form-page">
      <div className="page-title-row">
        <div className="event-title-row">
          <h1>{editing ? 'Edit event' : 'New event'}</h1>
          {status ? <StatusBadge status={status} /> : null}
        </div>
      </div>
      <Message type={message.type} text={message.text} />

      <form className="form" onSubmit={handleSubmit}>
        <fieldset disabled={locked}>
          <label>
            Title
            <input value={form.title} onChange={(e) => updateField('title', e.target.value)} required minLength={3} maxLength={120} />
          </label>
          <label>
            Description
            <textarea value={form.description} onChange={(e) => updateField('description', e.target.value)} required maxLength={2000} rows={4} />
          </label>
          <label>
            Place
            <input value={form.location} onChange={(e) => updateField('location', e.target.value)} required minLength={2} maxLength={120} />
          </label>
          <div className="form-row">
            <label>
              Starts (Cairo time)
              <input type="datetime-local" value={form.startsAt} onChange={(e) => updateField('startsAt', e.target.value)} required />
            </label>
            <label>
              Ends (Cairo time)
              <input type="datetime-local" value={form.endsAt} onChange={(e) => updateField('endsAt', e.target.value)} required />
            </label>
          </div>
          <div className="form-row">
            <label>
              Category
              <select value={form.categoryId} onChange={(e) => updateField('categoryId', e.target.value)} required>
                <option value="">Choose a category</option>
                {categories.map(function (category) {
                  return <option key={category.id} value={category.id}>{category.name}</option>;
                })}
              </select>
            </label>
            <label>
              Capacity
              <input type="number" min="1" max="5000" value={form.capacity} onChange={(e) => updateField('capacity', e.target.value)} />
            </label>
          </div>

          <div className="poster-field">
            <span className="poster-field-label">Poster</span>
            {posterPreview || currentPoster ? (
              <img className="poster-field-preview" src={posterPreview || currentPoster} alt="Event poster preview" />
            ) : null}
            <div className="poster-field-actions">
              <label className="button-secondary button-small file-button">
                {posterPreview || currentPoster ? 'Change poster' : 'Choose poster'}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePosterChosen} />
              </label>
              {poster ? (
                <button type="button" className="button-secondary button-small" onClick={clearPoster}>Remove</button>
              ) : null}
              <span className="muted">JPEG, PNG or WebP, up to 2 MB</span>
            </div>
          </div>

          <button type="button" className="button-secondary" onClick={handleCheck}>Check place and time</button>

          {clash ? (
            <Alternatives
              clashes={clash.clashes}
              alternatives={clash.alternatives}
              onPickSlot={pickSlot}
            />
          ) : null}

          {!editing ? (
            <SeriesOptions
              repeat={repeat}
              onChange={handleRepeatChange}
              onPreview={handleSeriesPreview}
              dates={seriesDates}
            />
          ) : null}

          <button type="submit" disabled={saving}>{submitLabel()}</button>
        </fieldset>
      </form>
    </section>
  );
}
