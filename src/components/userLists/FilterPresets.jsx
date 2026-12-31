"use client";

// /src/components/userLists/FilterPresets.jsx
// Presets de filtros de las páginas de usuario (lógica en
// lib/userLists/filterPresets.js): guardar con un título todo lo que hay
// elegido en la página y volver a ponerlo de una vez.
//   - `FilterPresetsButton`: el botón de la barra de escritorio.
//   - `FilterPresetsTrigger`: el de móvil, entre el buscador y los filtros.
//   - `FilterPresetsPanel`: la hoja (de lado desde 640px, inferior en móvil).
// `fields` describe la selección de la página:
//   { campo: { label, options: { valor: etiqueta }, fallback, value, set } }
//   { campo: { advanced: true, value, set } }   (filtros avanzados)
// `dynamic: true` en un campo: sus opciones salen de lo que hay cargado, así
// que el editor añade la guardada aunque ahora no esté.
// `showForViews: [vista]`: el campo solo se edita con esas vistas, como en la
// barra de la página.
// Las páginas con filtros avanzados pasan también `advancedSheet` y
// `advancedGroupProps`, para que el editor pinte los mismos grupos.

import { startTransition, useEffect, useId, useMemo, useRef, useState } from "react";
import { Bookmark, Check, MoreHorizontal, Pencil, RefreshCw, RotateCcw, SlidersHorizontal, Trash2 } from "lucide-react";
import {
  ControlledOptionsSheet,
  OptionsSheetTrigger,
  SheetAction,
  SheetOption,
  SheetOptionCollapse,
  SheetOptionGroup,
  useOptionsSheetOpen,
} from "@/components/ui/MobileOptionsSheet";
import { AdvancedFilterGroups, prefetchAdvancedFilters } from "@/components/userLists/AdvancedFilters";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { listActiveAdvancedFilters } from "@/lib/userLists/advancedFilters";
import {
  MAX_FILTER_PRESETS,
  MAX_PRESET_TITLE_LENGTH,
  addFilterPreset,
  editPresetState,
  filterPresetsKey,
  findMatchingPreset,
  normalizeFilterPresets,
  removeFilterPreset,
  renameFilterPreset,
  resolvePresetState,
  updateFilterPreset,
} from "@/lib/userLists/filterPresets";

const ACCENT_HEX = {
  red: "#ef4444",
  blue: "#3b82f6",
  emerald: "#10b981",
  amber: "#f59e0b",
  yellow: "#eab308",
};

// Sin límites de año propios: el preset enseña el rango tal como se guardó.
const ANY_YEAR = [0, 9999];

const createPresetId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// Lo que se aparta de lo normal en una selección, en una línea.
function summarize(state, fields) {
  return Object.entries(fields)
    .flatMap(([name, field]) => {
      if (field.advanced) {
        return listActiveAdvancedFilters(state[name], { yearBounds: ANY_YEAR }).map((filter) => filter.label);
      }
      if (state[name] === field.fallback) return [];
      return [`${field.label}: ${field.options[state[name]]}`];
    })
    .join(" · ");
}

export function FilterPresetsButton({ controller, accent = "red" }) {
  const { t } = useLanguage();
  const { authenticated } = useAuth();
  const open = useOptionsSheetOpen(controller);
  if (!authenticated) return null;
  return (
    <button
      type="button"
      onClick={controller.open}
      aria-haspopup="dialog"
      aria-expanded={open ? "true" : "false"}
      aria-label={t("Presets")}
      title={t("Presets")}
      className="sv-page-toolbar-trigger inline-flex h-11 min-w-0 shrink-0 items-center gap-2 rounded-2xl bg-gradient-to-br from-white/10 to-white/5 px-4 text-sm text-zinc-200 shadow-lg backdrop-blur-lg transition hover:from-white/15 hover:to-white/10"
    >
      <Bookmark className="h-4 w-4 shrink-0" style={{ color: ACCENT_HEX[accent] || ACCENT_HEX.red }} aria-hidden="true" />
      <span className="sv-cap-text sv-page-toolbar-value whitespace-nowrap font-bold text-white">{t("Presets")}</span>
    </button>
  );
}

export function FilterPresetsTrigger({ controller, accent = "red", className = "" }) {
  const { t } = useLanguage();
  const { authenticated } = useAuth();
  if (!authenticated) return null;
  return (
    <OptionsSheetTrigger
      controller={controller}
      aria-label={t("Presets")}
      className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-white/10 to-white/5 text-zinc-200 shadow-lg backdrop-blur-lg transition-all hover:bg-black/30 ${className}`}
    >
      <Bookmark className="h-4 w-4" style={{ color: ACCENT_HEX[accent] || ACCENT_HEX.red }} aria-hidden="true" />
    </OptionsSheetTrigger>
  );
}

export function FilterPresetsPanel({ controller, page, accent = "red", fields, advancedSheet = null, advancedGroupProps = null }) {
  const { t } = useLanguage();
  const { preferences, preferencesReady, saveUiSettings } = useAuth();
  const open = useOptionsSheetOpen(controller);
  const key = filterPresetsKey(page);
  const stored = preferences?.uiSettings?.[key];
  const presets = useMemo(() => normalizeFilterPresets(stored), [stored]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null); // { where, text }
  const [editing, setEditing] = useState(null); // { id, title, state }
  const [wasOpen, setWasOpen] = useState(open);
  const accentHex = ACCENT_HEX[accent] || ACCENT_HEX.red;
  const locked = saving || !preferencesReady;

  // Se limpia al abrir y no al cerrar: el editor sigue a la vista mientras la
  // hoja sale.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setEditing(null);
      setError(null);
    }
  }

  // La lógica pide los valores válidos; aquí van con su etiqueta.
  const shape = Object.fromEntries(
    Object.entries(fields).map(([name, field]) => [
      name,
      field.advanced ? { advanced: true } : { fallback: field.fallback, options: Object.keys(field.options) },
    ]),
  );
  const current = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.value]));

  // Devuelve si se ha guardado: el formulario solo se vacía entonces.
  const save = async (next, where) => {
    if (locked) return false;
    setSaving(true);
    setError(null);
    try {
      await saveUiSettings({ [key]: next });
      return true;
    } catch (cause) {
      setError({ where, text: cause?.message || t("No se pudieron guardar los cambios. Inténtalo de nuevo.") });
      return false;
    } finally {
      setSaving(false);
    }
  };

  // La página se repinta en transición.
  const putState = (state) => {
    const next = resolvePresetState(state, shape);
    startTransition(() => {
      for (const [name, field] of Object.entries(fields)) {
        if (field.advanced || next[name] !== field.value) field.set(next[name]);
      }
    });
  };

  const startEditing = (preset) => {
    prefetchAdvancedFilters(advancedSheet);
    setError(null);
    setEditing({ id: preset.id, title: preset.title, state: preset.state });
  };

  const stopEditing = () => {
    setError(null);
    setEditing(null);
  };

  const saveEditing = async () => {
    const { id, state } = editing;
    const preset = presets.find((entry) => entry.id === id);
    const applied = Boolean(preset && findMatchingPreset([preset], current, shape));
    if (!(await save(updateFilterPreset(presets, id, state), id))) return;
    if (applied) putState(state);
    setEditing((now) => (now?.id === id ? null : now));
  };

  return (
    <ControlledOptionsSheet
      controller={controller}
      title={editing ? editing.title : t("Presets")}
      subtitle={editing ? t("Editar filtros") : t("Guarda los filtros, el orden y la vista de esta página")}
      icon={editing ? SlidersHorizontal : Bookmark}
      accent={accent}
      placement="side"
      footer={
        editing ? (
          <div>
            {error?.where === editing.id ? (
              <p role="alert" className="mb-2 text-[13px] font-medium text-red-300">{error.text}</p>
            ) : null}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={stopEditing}
                disabled={saving}
                className="flex min-h-11 items-center rounded-2xl bg-gradient-to-br from-white/10 to-white/5 px-4 text-sm font-bold text-zinc-200 shadow-lg transition hover:from-white/15 hover:to-white/10 disabled:pointer-events-none disabled:opacity-40"
              >
                {t("Cancelar")}
              </button>
              <button
                type="button"
                onClick={saveEditing}
                disabled={locked}
                className="flex min-h-11 flex-1 items-center justify-center rounded-2xl px-4 text-sm font-black text-white shadow-lg transition hover:brightness-110 disabled:pointer-events-none disabled:opacity-40"
                style={{ background: accentHex }}
              >
                {t("Guardar cambios")}
              </button>
            </div>
          </div>
        ) : null
      }
    >
      {editing ? (
        <PresetEditor
          label={editing.title}
          state={editing.state}
          fields={fields}
          shape={shape}
          accent={accent}
          advancedGroupProps={advancedGroupProps}
          onChange={(field, value) =>
            setEditing((now) => now && { ...now, state: editPresetState(now.state, field, value) })
          }
        />
      ) : (
        <FilterPresetsBody
          accentHex={accentHex}
          fields={fields}
          shape={shape}
          current={current}
          presets={presets}
          save={save}
          locked={locked}
          error={error}
          setError={setError}
          onEdit={startEditing}
          onApply={(state) => {
            // Primero se cierra la hoja.
            controller.close();
            putState(state);
          }}
        />
      )}
    </ControlledOptionsSheet>
  );
}

// Los mismos grupos que las hojas de filtros, sobre la copia del preset: la
// página no cambia hasta guardar.
function PresetEditor({ label, state, fields, shape, accent, advancedGroupProps, onChange }) {
  const ref = useRef(null);
  // El botón que abre el editor desaparece: el foco pasa aquí, y la hoja, que
  // podía estar desplazada en la lista, vuelve arriba.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "start" });
  }, []);
  const values = resolvePresetState(state, shape);

  return (
    <div ref={ref} tabIndex={-1} role="group" aria-label={label} className="scroll-mt-4 space-y-5 outline-none">
      {Object.entries(fields).map(([name, field]) => {
        if (field.advanced) {
          return (
            <AdvancedFilterGroups
              key={name}
              {...advancedGroupProps}
              filters={values[name]}
              onChange={(next) => onChange(name, next)}
              accent={accent}
            />
          );
        }
        if (field.showForViews && !field.showForViews.includes(values.viewMode)) return null;
        const options = { ...field.options };
        let value = values[name];
        if (field.dynamic && typeof state[name] === "string" && state[name]) {
          value = state[name];
          options[value] ??= value;
        }
        const isSubGroup = name === "subGroupBy";
        const group = (
          <SheetOptionGroup label={field.label} single>
            {Object.entries(options)
              .filter(([option]) => !isSubGroup || option === "none" || option !== values.groupBy)
              .map(([option, text]) => (
                <SheetOption key={option} active={value === option} onClick={() => onChange(name, option)}>
                  {text}
                </SheetOption>
              ))}
          </SheetOptionGroup>
        );
        return isSubGroup ? (
          <SheetOptionCollapse key={name} open={values.groupBy !== "none"}>{group}</SheetOptionCollapse>
        ) : (
          <div key={name}>{group}</div>
        );
      })}
    </div>
  );
}

function TitleForm({ value, onChange, onSubmit, onCancel = null, disabled, error, label, submitLabel, accentHex, autoFocus = false }) {
  const { t } = useLanguage();
  const errorId = useId();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="flex gap-2">
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={MAX_PRESET_TITLE_LENGTH}
          aria-label={label}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? errorId : undefined}
          placeholder={label}
          autoFocus={autoFocus}
          autoComplete="off"
          className="h-11 min-w-0 flex-1 rounded-2xl bg-white/10 px-4 text-base text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-white/40 sm:text-sm"
        />
        <button
          type="submit"
          disabled={disabled || !value.trim()}
          className="flex h-11 shrink-0 items-center justify-center rounded-2xl px-4 text-sm font-black text-white shadow-lg transition hover:brightness-110 disabled:pointer-events-none disabled:opacity-40"
          style={{ background: accentHex }}
        >
          {submitLabel}
        </button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-2 text-[13px] font-medium text-red-300">{t(error)}</p>
      ) : null}
      {onCancel ? (
        <button type="button" onClick={onCancel} className="mt-1 min-h-9 px-1 text-[13px] font-bold text-zinc-400 transition hover:text-white">
          {t("Cancelar")}
        </button>
      ) : null}
    </form>
  );
}

function FilterPresetsBody({ accentHex, fields, shape, current, presets, save, locked, error, setError, onEdit, onApply }) {
  const { t } = useLanguage();
  const [title, setTitle] = useState("");
  const [menuId, setMenuId] = useState(null);
  const [renaming, setRenaming] = useState(null); // { title }
  const [confirmingId, setConfirmingId] = useState(null);
  const matching = findMatchingPreset(presets, current, shape);
  // Restablecer conserva la vista y la imagen: no son filtros y cambiarlas
  // guarda la vista por defecto de la cuenta. Lo que falta vuelve a su valor.
  const resetState = { viewMode: current.viewMode, imageMode: current.imageMode };
  const canReset = !findMatchingPreset([{ state: resetState }], current, shape);
  const currentSummary = summarize(resolvePresetState(current, shape), fields);

  const errorText = (code) =>
    ({
      empty: t("Escribe un título."),
      duplicate: t("Ya tienes un preset con ese título."),
      full: t("Has llegado al máximo de {n} presets en esta página.", { n: MAX_FILTER_PRESETS }),
    })[code];

  const closeMenu = () => {
    setMenuId(null);
    setRenaming(null);
    setConfirmingId(null);
    setError(null);
  };

  const handleSave = async () => {
    const result = addFilterPreset(presets, { id: createPresetId(), title, state: current });
    if (result.error) {
      setError({ where: "new", text: errorText(result.error) });
      return;
    }
    if (await save(result.presets, "new")) setTitle("");
  };

  const handleRename = async (preset) => {
    const result = renameFilterPreset(presets, preset.id, renaming.title);
    if (result.error) {
      setError({ where: preset.id, text: errorText(result.error) });
      return;
    }
    if (await save(result.presets, preset.id)) closeMenu();
  };

  return (
    <div className="space-y-5">
      <section>
        <TitleForm
          value={title}
          onChange={setTitle}
          onSubmit={handleSave}
          disabled={locked}
          error={error?.where === "new" ? error.text : null}
          label={t("Título del preset")}
          submitLabel={t("Guardar")}
          accentHex={accentHex}
        />
        <p className="mt-2 text-[13px] text-zinc-400">
          {currentSummary || t("Selección por defecto")}
        </p>
        <div className="mt-3">
          <SheetAction icon={RotateCcw} disabled={!canReset} onClick={() => onApply(resetState)}>
            {t("Restablecer filtros")}
          </SheetAction>
        </div>
      </section>

      {presets.length ? (
        <ul className="space-y-2">
          {presets.map((preset) => {
            const active = matching?.id === preset.id;
            const menuOpen = menuId === preset.id;
            const summary = summarize(resolvePresetState(preset.state, shape), fields);
            return (
              <li key={preset.id} className="rounded-2xl bg-gradient-to-br from-white/10 to-white/5 shadow-lg">
                <div className="flex items-stretch">
                  <button
                    type="button"
                    onClick={() => onApply(preset.state)}
                    aria-pressed={active ? "true" : "false"}
                    className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-2xl py-2.5 pl-4 pr-2 text-left transition hover:bg-white/5"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-white">{preset.title}</span>
                      <span className="block truncate text-[13px] text-zinc-400">{summary || t("Selección por defecto")}</span>
                    </span>
                    {active ? <Check className="h-4 w-4 shrink-0" style={{ color: accentHex }} aria-hidden="true" /> : null}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeMenu();
                      if (!menuOpen) setMenuId(preset.id);
                    }}
                    aria-expanded={menuOpen ? "true" : "false"}
                    aria-label={t("Opciones de {title}", { title: preset.title })}
                    className="flex w-12 shrink-0 items-center justify-center rounded-2xl text-zinc-400 transition hover:bg-white/5 hover:text-white"
                  >
                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {menuOpen ? (
                  <div className="space-y-2 px-2 pb-2">
                    {renaming ? (
                      <TitleForm
                        value={renaming.title}
                        onChange={(next) => setRenaming({ title: next })}
                        onSubmit={() => handleRename(preset)}
                        onCancel={closeMenu}
                        disabled={locked}
                        error={error?.where === preset.id ? error.text : null}
                        label={t("Título del preset")}
                        submitLabel={t("Guardar")}
                        accentHex={accentHex}
                        autoFocus
                      />
                    ) : (
                      <>
                        <SheetAction icon={Pencil} disabled={locked} onClick={() => { setError(null); setRenaming({ title: preset.title }); }}>
                          {t("Renombrar")}
                        </SheetAction>
                        <SheetAction icon={SlidersHorizontal} disabled={locked} onClick={() => onEdit(preset)}>
                          {t("Editar filtros")}
                        </SheetAction>
                        <SheetAction
                          icon={RefreshCw}
                          disabled={locked || active}
                          onClick={async () => {
                            if (await save(updateFilterPreset(presets, preset.id, current), preset.id)) closeMenu();
                          }}
                        >
                          {t("Guardar aquí la selección actual")}
                        </SheetAction>
                        <SheetAction
                          icon={Trash2}
                          tone="danger"
                          disabled={locked}
                          onClick={async () => {
                            if (confirmingId !== preset.id) {
                              setConfirmingId(preset.id);
                              return;
                            }
                            if (await save(removeFilterPreset(presets, preset.id), preset.id)) closeMenu();
                          }}
                        >
                          {confirmingId === preset.id ? t("Toca otra vez para borrar") : t("Borrar preset")}
                        </SheetAction>
                        {error?.where === preset.id ? (
                          <p role="alert" className="px-2 text-[13px] font-medium text-red-300">{error.text}</p>
                        ) : null}
                      </>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-zinc-400">
          {t("Aún no tienes presets en esta página. Elige los filtros, ponles un título y guárdalos.")}
        </p>
      )}
    </div>
  );
}
