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

import { startTransition, useId, useMemo, useState } from "react";
import { Bookmark, Check, MoreHorizontal, Pencil, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import {
  ControlledOptionsSheet,
  OptionsSheetTrigger,
  SheetAction,
  useOptionsSheetOpen,
} from "@/components/ui/MobileOptionsSheet";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { listActiveAdvancedFilters } from "@/lib/userLists/advancedFilters";
import {
  MAX_FILTER_PRESETS,
  MAX_PRESET_TITLE_LENGTH,
  addFilterPreset,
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
      <span className="sv-page-toolbar-value whitespace-nowrap font-bold text-white">{t("Presets")}</span>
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

export function FilterPresetsPanel({ controller, page, accent = "red", fields }) {
  const { t } = useLanguage();
  return (
    <ControlledOptionsSheet
      controller={controller}
      title={t("Presets")}
      subtitle={t("Guarda los filtros, el orden y la vista de esta página")}
      icon={Bookmark}
      accent={accent}
      placement="side"
    >
      <FilterPresetsBody page={page} accent={accent} fields={fields} onApplied={controller.close} />
    </ControlledOptionsSheet>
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

function FilterPresetsBody({ page, accent, fields, onApplied }) {
  const { t } = useLanguage();
  const { preferences, preferencesReady, saveUiSettings } = useAuth();
  const key = filterPresetsKey(page);
  const stored = preferences?.uiSettings?.[key];
  const presets = useMemo(() => normalizeFilterPresets(stored), [stored]);
  const [title, setTitle] = useState("");
  const [menuId, setMenuId] = useState(null);
  const [renaming, setRenaming] = useState(null); // { id, title }
  const [confirmingId, setConfirmingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null); // { where, text }
  const accentHex = ACCENT_HEX[accent] || ACCENT_HEX.red;
  const locked = saving || !preferencesReady;

  // La lógica pide los valores válidos; aquí van con su etiqueta.
  const shape = Object.fromEntries(
    Object.entries(fields).map(([name, field]) => [
      name,
      field.advanced ? { advanced: true } : { fallback: field.fallback, options: Object.keys(field.options) },
    ]),
  );
  const current = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.value]));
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

  // Primero se cierra la hoja; la página se repinta en transición.
  const applyState = (state) => {
    const next = resolvePresetState(state, shape);
    onApplied();
    startTransition(() => {
      for (const [name, field] of Object.entries(fields)) {
        if (field.advanced || next[name] !== field.value) field.set(next[name]);
      }
    });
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
          <SheetAction icon={RotateCcw} disabled={!canReset} onClick={() => applyState(resetState)}>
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
                    onClick={() => applyState(preset.state)}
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
