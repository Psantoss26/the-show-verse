"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { Loader2, Eye } from "lucide-react";
import { useCenteredGlyphOffset } from "@/hooks/useCenteredGlyphOffset";
import LiquidGlassOpticalLayers from "@/components/ui/LiquidGlassOpticalLayers";
import {
  LIQUID_GLASS_ELEVATION,
  LIQUID_GLASS_SURFACE_CARD,
} from "@/lib/ui/liquidGlass";

/**
 * LiquidButton: Botón con efecto de gotas/cristal líquido
 * Con interacción mejorada entre botones, trail effect y explosión optimizada
 */
export default function LiquidButton({
  children,
  onClick,
  disabled = false,
  readOnly = false,
  active = false,
  className = "",
  title = "",
  activeColor = "blue",
  loading = false,
  groupId = "default",
  liquidGlass = false,
  fillPercentage,
  playsCount,
  progressPercent,
  ...props
}) {
  const buttonRef = useRef(null);
  const canvasRef = useRef(null);
  // Texto del badge (veces vista, o progreso de serie con su "%"): se mide su
  // tinta real para centrarla en los dos ejes, ver `useCenteredGlyphOffset`.
  const badgeText =
    playsCount > 0
      ? String(playsCount)
      : progressPercent && progressPercent !== "100%"
        ? progressPercent
        : "";
  const { ref: badgeRef, style: badgeStyle } =
    useCenteredGlyphOffset(badgeText);
  const [isHovered, setIsHovered] = useState(false);
  const [ripples, setRipples] = useState([]);
  const [proximityGlow, setProximityGlow] = useState(0);
  const [isExploding, setIsExploding] = useState(false);
  const animationFrameRef = useRef(null);
  const particlesRef = useRef([]);
  const explosionParticlesRef = useRef([]);
  const trailPointsRef = useRef([]);
  const lastMousePosRef = useRef({ x: 0, y: 0 });

  // Colores usando arrays RGB para facilitar conversión a rgba
  const colors = {
    blue: {
      rgb: [59, 130, 246],
      secondary: [147, 197, 253],
      glow: "rgba(59, 130, 246, 0.5)",
    },
    red: {
      rgb: [239, 68, 68],
      secondary: [252, 165, 165],
      glow: "rgba(239, 68, 68, 0.5)",
    },
    yellow: {
      rgb: [234, 179, 8],
      secondary: [253, 224, 71],
      glow: "rgba(234, 179, 8, 0.5)",
    },
    amber: {
      rgb: [245, 158, 11],
      secondary: [253, 230, 138],
      glow: "rgba(245, 158, 11, 0.5)",
    },
    purple: {
      rgb: [168, 85, 247],
      secondary: [216, 180, 254],
      glow: "rgba(168, 85, 247, 0.5)",
    },
    green: {
      rgb: [34, 197, 94],
      secondary: [134, 239, 172],
      glow: "rgba(34, 197, 94, 0.5)",
    },
    // Esmeralda (emerald-500 / emerald-300), distinto del verde de "visto".
    emerald: {
      rgb: [16, 185, 129],
      secondary: [110, 231, 183],
      glow: "rgba(16, 185, 129, 0.5)",
    },
    teal: {
      rgb: [20, 184, 166],
      secondary: [153, 246, 228],
      glow: "rgba(20, 184, 166, 0.5)",
    },
    orange: {
      rgb: [249, 115, 22],
      secondary: [253, 186, 116],
      glow: "rgba(249, 115, 22, 0.5)",
    },
  };

  const currentColors = colors[activeColor] || colors.blue;

  // Helper para convertir RGB a rgba
  const toRgba = (rgb, alpha) =>
    `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;

  // Generar partículas flotantes
  const generateParticles = useCallback(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();

    particlesRef.current = Array.from({ length: 12 }, () => ({
      x: Math.random() * rect.width,
      y: Math.random() * rect.height,
      vx: (Math.random() - 0.5) * 0.8,
      vy: (Math.random() - 0.5) * 0.8,
      size: Math.random() * 4 + 1.5,
      opacity: Math.random() * 0.6 + 0.3,
      phase: Math.random() * Math.PI * 2,
    }));
  }, []);

  // Crear efecto de gota/ondulación
  const createRipple = useCallback((x, y, intensity = 0.8, maxRadius = 100) => {
    const id = Date.now() + Math.random();
    const newRipple = {
      id,
      x,
      y,
      radius: 0,
      maxRadius,
      opacity: intensity,
      speed: 2.5,
    };

    setRipples((prev) => [...prev, newRipple]);

    // Eliminar después de la animación
    setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 1000);
  }, []);

  // Crear efecto de explosión optimizado
  const createExplosion = useCallback((x, y) => {
    const particles = [];
    const particleCount = 12;

    for (let i = 0; i < particleCount; i++) {
      const angle = (Math.PI * 2 * i) / particleCount;
      const speed = 2.5 + Math.random() * 3;
      const size = 2 + Math.random() * 3;

      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size,
        opacity: 1,
        decay: 0.025 + Math.random() * 0.015,
      });
    }

    explosionParticlesRef.current = particles;
    setIsExploding(true);

    setTimeout(() => {
      explosionParticlesRef.current = [];
      setIsExploding(false);
    }, 500);
  }, []);

  // Propagar evento a otros botones del grupo
  const propagateToGroup = useCallback(
    (eventType, detail) => {
      if (!buttonRef.current) return;

      const rect = buttonRef.current.getBoundingClientRect();
      const event = new CustomEvent(`liquid-${eventType}`, {
        detail: {
          ...detail,
          sourceX: rect.left + rect.width / 2,
          sourceY: rect.top + rect.height / 2,
          color: toRgba(currentColors.rgb, 1),
          groupId,
        },
        bubbles: true,
      });
      document.dispatchEvent(event);
    },
    [currentColors, toRgba, groupId],
  );

  // Escuchar eventos de otros botones
  useEffect(() => {
    const button = buttonRef.current;
    // El cristal de las fichas no participa en las ondas de grupo (ver
    // `.sv-lg-btn` en globals.css): sus estados son CSS y no escuchan a nadie.
    if (!button || liquidGlass) return;

    const handleLiquidSpread = (e) => {
      if (e.detail.groupId !== groupId) return;

      const rect = button.getBoundingClientRect();
      const buttonX = rect.left + rect.width / 2;
      const buttonY = rect.top + rect.height / 2;
      const distance = Math.hypot(
        e.detail.sourceX - buttonX,
        e.detail.sourceY - buttonY,
      );

      if (distance < 300 && distance > 0) {
        const delay = distance * 0.3;
        const intensity = Math.max(0.2, 0.8 - distance / 400);
        setTimeout(() => {
          createRipple(rect.width / 2, rect.height / 2, intensity, 80);
        }, delay);
      }
    };

    const handleLiquidClick = (e) => {
      if (e.detail.groupId !== groupId) return;

      const rect = button.getBoundingClientRect();
      const buttonX = rect.left + rect.width / 2;
      const buttonY = rect.top + rect.height / 2;
      const distance = Math.hypot(
        e.detail.sourceX - buttonX,
        e.detail.sourceY - buttonY,
      );

      if (distance < 400 && distance > 0) {
        const delay = distance * 0.8;
        const intensity = Math.max(0.3, 1 - distance / 500);
        setTimeout(() => {
          createRipple(rect.width / 2, rect.height / 2, intensity, 120);
          setTimeout(() => {
            createRipple(rect.width / 2, rect.height / 2, intensity * 0.6, 90);
          }, 100);
        }, delay);
      }
    };

    const handleLiquidProximity = (e) => {
      if (e.detail.groupId !== groupId || disabled) return;

      const rect = button.getBoundingClientRect();
      const buttonX = rect.left + rect.width / 2;
      const buttonY = rect.top + rect.height / 2;
      const distance = Math.hypot(
        e.detail.mouseX - buttonX,
        e.detail.mouseY - buttonY,
      );

      const maxDistance = 200;
      if (distance < maxDistance) {
        const intensity = 1 - distance / maxDistance;
        setProximityGlow(intensity * 0.6);
      } else {
        setProximityGlow(0);
      }
    };

    document.addEventListener("liquid-spread", handleLiquidSpread);
    document.addEventListener("liquid-click", handleLiquidClick);
    document.addEventListener("liquid-proximity", handleLiquidProximity);

    return () => {
      document.removeEventListener("liquid-spread", handleLiquidSpread);
      document.removeEventListener("liquid-click", handleLiquidClick);
      document.removeEventListener("liquid-proximity", handleLiquidProximity);
    };
  }, [createRipple, groupId, disabled, liquidGlass]);

  // Animación del canvas optimizada
  useEffect(() => {
    // El bucle del canvas (partículas decorativas) solo corre durante una
    // INTERACCIÓN real: hover, proximidad del puntero o explosión. NO se mantiene
    // vivo por el estado `active` (p. ej. el botón de soundtrack del hero, activo
    // por defecto): un botón siempre montado y `active` dejaba el rAF corriendo
    // para siempre, y como `animate()` llama a getBoundingClientRect() en cada
    // frame, forzaba un reflow por frame que competía con las animaciones de
    // layout (framer-motion) de las vistas previas de las tarjetas → parpadeo.
    // El "glow" del estado activo es CSS en línea (backgroundColor/boxShadow),
    // independiente del canvas, así que el aspecto activo se conserva igual.
    if (!isHovered && proximityGlow === 0 && !isExploding) {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");

    if (particlesRef.current.length === 0) {
      generateParticles();
    }

    let time = 0;

    const animate = () => {
      const currentRect = canvas.getBoundingClientRect();
      if (
        canvas.width !== currentRect.width * 2 ||
        canvas.height !== currentRect.height * 2
      ) {
        canvas.width = currentRect.width * 2;
        canvas.height = currentRect.height * 2;
        ctx.scale(2, 2);
      }

      ctx.clearRect(0, 0, currentRect.width, currentRect.height);
      time += 0.016;

      // Dibujar partículas de explosión optimizadas
      const expParticles = explosionParticlesRef.current;
      if (expParticles.length > 0) {
        const validParticles = [];
        for (let i = 0; i < expParticles.length; i++) {
          const particle = expParticles[i];
          particle.x += particle.vx;
          particle.y += particle.vy;
          particle.vy += 0.12;
          particle.opacity -= particle.decay;
          particle.vx *= 0.99;

          if (particle.opacity > 0) {
            validParticles.push(particle);

            ctx.fillStyle = toRgba(currentColors.rgb, particle.opacity * 0.9);
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = toRgba(
              currentColors.secondary,
              particle.opacity * 0.4,
            );
            ctx.beginPath();
            ctx.arc(
              particle.x - particle.vx * 0.5,
              particle.y - particle.vy * 0.5,
              particle.size * 0.6,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
        }
        explosionParticlesRef.current = validParticles;
      }

      // Dibujar trail points optimizados
      const validTrails = [];
      for (let i = 0; i < trailPointsRef.current.length; i++) {
        const point = trailPointsRef.current[i];
        point.life -= 0.025;

        if (point.life > 0) {
          validTrails.push(point);
          ctx.fillStyle = toRgba(currentColors.secondary, point.life * 0.5);
          ctx.beginPath();
          ctx.arc(point.x, point.y, point.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      trailPointsRef.current = validTrails;

      // Dibujar ondulaciones
      ripples.forEach((ripple) => {
        ripple.radius += ripple.speed;
        ripple.opacity = Math.max(
          0,
          ripple.opacity * (1 - ripple.radius / ripple.maxRadius),
        );

        const gradient = ctx.createRadialGradient(
          ripple.x,
          ripple.y,
          0,
          ripple.x,
          ripple.y,
          ripple.radius,
        );
        gradient.addColorStop(0, toRgba(currentColors.rgb, ripple.opacity));
        gradient.addColorStop(
          0.5,
          toRgba(currentColors.secondary, ripple.opacity * 0.5),
        );
        gradient.addColorStop(1, "transparent");

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(ripple.x, ripple.y, ripple.radius, 0, Math.PI * 2);
        ctx.fill();
      });

      // Dibujar partículas ambientales
      if (isHovered || active || proximityGlow > 0) {
        particlesRef.current.forEach((particle) => {
          particle.x += particle.vx + Math.sin(time * 2 + particle.phase) * 0.4;
          particle.y += particle.vy + Math.cos(time * 2 + particle.phase) * 0.4;

          if (particle.x < 0 || particle.x > currentRect.width)
            particle.vx *= -1;
          if (particle.y < 0 || particle.y > currentRect.height)
            particle.vy *= -1;

          particle.x = Math.max(0, Math.min(currentRect.width, particle.x));
          particle.y = Math.max(0, Math.min(currentRect.height, particle.y));

          const particleOpacity =
            particle.opacity * (isHovered || active ? 1 : proximityGlow * 1.5);

          const gradient = ctx.createRadialGradient(
            particle.x,
            particle.y,
            0,
            particle.x,
            particle.y,
            particle.size * 2,
          );
          gradient.addColorStop(
            0,
            toRgba(currentColors.secondary, particleOpacity),
          );
          gradient.addColorStop(1, "transparent");

          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.arc(particle.x, particle.y, particle.size * 2, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      animationFrameRef.current = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [
    isHovered,
    active,
    ripples,
    proximityGlow,
    isExploding,
    currentColors,
    generateParticles,
    toRgba,
  ]);

  // ESTADOS DEL CRISTAL (variante `liquidGlass`, la de las fichas).
  // Nada de estado de React: el puntero escribe variables CSS y atributos en el
  // propio botón y `.sv-lg-btn` (globals.css) pinta el reflejo, el hundimiento y
  // el destello. Así un hover o un toque no re-renderiza la fila entera.
  const setGlassPoint = (e, xVar, yVar) => {
    const el = buttonRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty(xVar, `${e.clientX - rect.left}px`);
    el.style.setProperty(yVar, `${e.clientY - rect.top}px`);
  };
  const releaseGlass = () => {
    buttonRef.current?.removeAttribute("data-pressed");
  };
  const glassHandlers = liquidGlass
    ? {
        onPointerMove: (e) => {
          if (e.pointerType === "mouse") setGlassPoint(e, "--lg-mx", "--lg-my");
        },
        onPointerDown: (e) => {
          if (disabled || loading || readOnly || e.button > 0) return;
          setGlassPoint(e, "--lg-px", "--lg-py");
          buttonRef.current?.setAttribute("data-pressed", "");
        },
        onPointerUp: releaseGlass,
        onPointerCancel: releaseGlass,
        onPointerLeave: releaseGlass,
      }
    : null;

  const handleMouseMove = (e) => {
    if (disabled || liquidGlass) return;

    const rect = buttonRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    lastMousePosRef.current = { x, y };

    if (Math.random() > 0.75 && trailPointsRef.current.length < 15) {
      trailPointsRef.current.push({
        x,
        y,
        size: Math.random() * 3 + 1.5,
        life: 1,
      });
    }

    if (Math.random() > 0.9) {
      createRipple(x, y, 0.4, 60);
    }

    propagateToGroup("proximity", {
      mouseX: e.clientX,
      mouseY: e.clientY,
    });

    if (Math.random() > 0.85) {
      propagateToGroup("spread", {});
    }
  };

  const handleMouseEnter = (e) => {
    if (disabled || liquidGlass) return;
    setIsHovered(true);
    const rect = buttonRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    createRipple(x, y, 1, 100);
    propagateToGroup("spread", {});
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    setProximityGlow(0);
  };

  const handleClick = (e) => {
    if (disabled || loading) return;
    if (liquidGlass) {
      if (onClick) onClick(e);
      return;
    }

    const rect = buttonRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    createExplosion(x, y);

    createRipple(x, y, 1, 150);
    setTimeout(() => createRipple(x, y, 0.6, 100), 80);

    propagateToGroup("click", {});

    if (onClick) onClick(e);
  };

  const primaryColor = toRgba(currentColors.rgb, 1);
  const secondaryColor = toRgba(currentColors.secondary, 1);
  const bgColor = toRgba(currentColors.rgb, 0.3);
  const isLabeled = className.includes("labeled");
  const hoverScale = isHovered && !disabled ? (isLabeled ? 1.03 : 1.06) : 1;
  const proximityScale = proximityGlow > 0 ? 1 + proximityGlow * 0.04 : 1;
  const explosionScale = isExploding ? (isLabeled ? 1.05 : 1.08) : 1;
  const finalScale = Math.max(hoverScale, proximityScale) * explosionScale;
  // ACABADO DE CRISTAL: la MISMA receta que el resto de la ficha, tomada de
  // liquidGlass.js en vez de repetir aquí las clases. Así el marcador, las
  // tarjetas de info y estos botones no pueden divergir.
  //
  // El cristal entra sin elevación (`_SURFACE_CARD`) y la elevación se añade
  // aparte, porque el botón la enciende y la apaga por estado: `disabled` va sin
  // sombra, y en hover/activo el `style` de abajo la sustituye por el resplandor
  // de color. Se comprobó que la sombra de la familia NO emborrona esta fila:
  // con nueve círculos de 52px separados 12px, los huecos pasan de 67.0 a 63.0
  // de luminancia media, lejos del 106→73 que sí medía la columna de tarjetas.
  // El halo blanco de esa sombra es justo lo que les faltaba para leerse del
  // mismo material que el navbar y el menú de secciones.
  const surfaceClass = liquidGlass
    ? LIQUID_GLASS_SURFACE_CARD
    : "backdrop-blur-[50px] black/20 bg-gradient-to-br from-white/10 via-transparent to-black/40";
  const elevationClass = liquidGlass
    ? LIQUID_GLASS_ELEVATION
    : "shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]";
  // Botones de relleno blanco (tráiler, soundtrack): su cristal es opaco, así
  // que el tinte de color del estado activo no se les aplica y el reflejo y el
  // destello de pulsación van en oscuro (ver `[data-solid]` en globals.css).
  const isSolid = liquidGlass && className.includes("!bg-white");

  return (
    <button
      ref={buttonRef}
      onClick={handleClick}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onMouseMove={handleMouseMove}
      {...glassHandlers}
      disabled={disabled || loading || readOnly}
      data-online-only={readOnly ? "true" : undefined}
      aria-label={title}
      data-liquid-button="true"
      data-group-id={groupId}
      data-active={liquidGlass && active && !disabled ? "" : undefined}
      data-solid={isSolid ? "" : undefined}
      className={`
        relative group/liquid
        w-12 h-12 rounded-full
        flex items-center justify-center text-white
        ${surfaceClass}
        ${liquidGlass ? "sv-lg-btn" : ""}
        ${
          disabled
            ? "text-white/30 cursor-not-allowed"
            : active || liquidGlass
              ? `${elevationClass} ${active ? "" : "text-zinc-100"}`
              : `${elevationClass} text-zinc-200 hover:bg-white/10 hover:text-white`
        }
        ${
          liquidGlass
            ? ""
            : isExploding
            ? ""
            // `transition-all` incluía `backdrop-filter` y `box-shadow`, que en
            // una fila de botones de cristal son de lo más caro que hay: cada
            // cambio de estado (o de cualquier propiedad heredada durante la
            // entrada) obligaba a recalcular el desenfoque de fondo de los nueve
            // botones a la vez. Se transiciona solo lo que de verdad cambia aquí.
            : "transition-[transform,background-color,color,opacity] duration-300"
        }
        ${className}
      `}
      style={liquidGlass ? {
        "--lg-rgb": currentColors.rgb.join(","),
        "--lg-rgb2": currentColors.secondary.join(","),
        color: active && !disabled && !isSolid ? secondaryColor : undefined,
      } : {
        transform: `scale(${finalScale}) ${isExploding ? (isLabeled ? "rotate(0.5deg)" : "rotate(1.5deg)") : ""}`,
        transition: isExploding
          ? "transform 0.12s cubic-bezier(0.25, 1, 0.5, 1)"
          : undefined,
        backgroundColor: active && !disabled ? bgColor : undefined,
        color: active && !disabled ? secondaryColor : undefined,
        boxShadow:
          (isHovered || active || proximityGlow > 0 || isExploding) && !disabled
            ? `0 0 ${20 + proximityGlow * 30 + (isExploding ? 30 : 0)}px ${currentColors.glow}`
            : undefined,
      }}
      {...props}
    >
      {/* Capa interna con recorte circular para los efectos líquidos */}
      <div className="absolute inset-0 overflow-hidden rounded-full pointer-events-none">
        {liquidGlass && <LiquidGlassOpticalLayers />}

        {liquidGlass && (
          <>
            <span aria-hidden="true" className="sv-lg-tint" />
            <span aria-hidden="true" className="sv-lg-sheen" />
            <span aria-hidden="true" className="sv-lg-spec" />
            <span aria-hidden="true" className="sv-lg-press" />
          </>
        )}

        {!liquidGlass && <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{
            opacity:
              isHovered || active
                ? 0.8
                : isExploding
                  ? 1
                  : Math.max(0.3, proximityGlow),
            transition: "opacity 0.3s",
          }}
        />}

        {!liquidGlass && (isHovered || active || proximityGlow > 0.3 || isExploding) &&
          !disabled && (
            <div
              className={`absolute inset-0 rounded-full pointer-events-none ${isExploding ? "" : "sv-liquid-loop"}`}
              style={{
                background: `linear-gradient(135deg, 
                ${toRgba(currentColors.secondary, 0.2)} 0%, 
                transparent 40%, 
                ${toRgba(currentColors.rgb, 0.1)} 60%, 
                transparent 100%)`,
                animation: isExploding
                  ? "liquidExplosionFlash 0.3s ease-out"
                  : "liquidShine 3s ease-in-out infinite",
                opacity: isExploding
                  ? 1
                  : isHovered || active
                    ? 1
                    : proximityGlow,
              }}
            />
          )}

        {!liquidGlass && (isHovered || active || proximityGlow > 0.2 || isExploding) &&
          !disabled && (
            <div
              className="sv-liquid-loop absolute inset-0 rounded-full pointer-events-none"
              style={{
                border: `2px solid ${primaryColor}`,
                opacity: 0.3 + proximityGlow * 0.4 + (isExploding ? 0.3 : 0),
                animation: "liquidPulse 2s ease-in-out infinite",
              }}
            />
          )}

        {/* Efecto de relleno estilo batería */}
        {fillPercentage !== undefined &&
          fillPercentage !== null &&
          fillPercentage > 0 && (
            <div
              className="absolute bottom-0 left-0 w-full pointer-events-none transition-all duration-1000 ease-out z-0"
              style={{
                height: `${Math.min(100, Math.max(0, fillPercentage))}%`,
                background: `linear-gradient(to top, ${toRgba(currentColors.rgb, 0.4)}, ${toRgba(currentColors.rgb, 0.15)})`,
                boxShadow: `0 -2px 10px ${toRgba(currentColors.secondary, 0.3)}`,
              }}
            />
          )}
      </div>

      <div className="relative z-10 w-full h-full flex items-center justify-center">
        {loading ? (
          <Loader2 className="w-6 h-6 animate-spin" />
        ) : playsCount > 0 ? (
          <span
            ref={badgeRef}
            style={badgeStyle}
            className={`font-black leading-none ${
              String(playsCount).length === 1
                ? "text-2xl"
                : "text-xl tracking-tighter"
            }`}
          >
            {playsCount}
          </span>
        ) : progressPercent ? (
          (() => {
            if (progressPercent === "100%") {
              return (
                <Eye className="w-7 h-7 stroke-[2.5px] text-emerald-300 drop-shadow-md" />
              );
            }
            const numberPart = progressPercent.replace("%", "");
            // El "%" es relativo al número para mantener aire lateral, pero el
            // valor principal conserva el tamaño de la puntuación de usuario.
            // Se centra la tinta del GRUPO (número + "%"), no solo la del
            // número: el "%" también pesa en el equilibrio horizontal.
            const fontSizeClass =
              numberPart.length >= 2 ? "text-xl tracking-tighter" : "text-2xl";
            return (
              <div
                ref={badgeRef}
                style={badgeStyle}
                className={`flex items-baseline leading-none gap-px ${fontSizeClass}`}
              >
                <span className="font-black drop-shadow-md">
                  {numberPart}
                </span>
                <span className="font-bold text-[0.5em] text-white drop-shadow-sm">
                  %
                </span>
              </div>
            );
          })()
        ) : (
          children
        )}
      </div>

      <style jsx>{`
        @keyframes liquidShine {
          0%,
          100% {
            transform: translateX(-100%) translateY(-100%) rotate(0deg);
            opacity: 0;
          }
          50% {
            transform: translateX(100%) translateY(100%) rotate(180deg);
            opacity: 1;
          }
        }

        @keyframes liquidPulse {
          0%,
          100% {
            transform: scale(1);
            opacity: 0.3;
          }
          50% {
            transform: scale(1.15);
            opacity: 0.7;
          }
        }

        @keyframes liquidExplosionFlash {
          0% {
            opacity: 1;
            filter: brightness(1.5);
          }
          40% {
            opacity: 0.85;
            filter: brightness(2);
          }
          100% {
            opacity: 1;
            filter: brightness(1);
          }
        }
      `}</style>
    </button>
  );
}
