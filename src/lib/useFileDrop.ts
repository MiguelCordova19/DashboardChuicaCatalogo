import { useRef, useState, type DragEvent } from 'react';

interface UseFileDropOptions {
  disabled?: boolean;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
}

/**
 * Maneja arrastrar y soltar archivos sobre una zona concreta.
 * Devuelve si hay un arrastre activo y las props que deben aplicarse al contenedor.
 */
export function useFileDrop({ disabled = false, multiple = true, onFiles }: UseFileDropOptions) {
  const [dragActive, setDragActive] = useState(false);
  const depth = useRef(0);

  function hasFiles(event: DragEvent<HTMLElement>): boolean {
    return Array.from(event.dataTransfer.types ?? []).includes('Files');
  }

  function handleDragEnter(event: DragEvent<HTMLElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (disabled) return;
    depth.current += 1;
    setDragActive(true);
  }

  function handleDragOver(event: DragEvent<HTMLElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (disabled) return;
    event.dataTransfer.dropEffect = 'copy';
  }

  function handleDragLeave() {
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDragActive(false);
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth.current = 0;
    setDragActive(false);
    if (disabled) return;
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length === 0) return;
    onFiles(multiple ? files : files.slice(0, 1));
  }

  return {
    dragActive,
    dropZoneProps: {
      onDragEnter: handleDragEnter,
      onDragOver: handleDragOver,
      onDragLeave: handleDragLeave,
      onDrop: handleDrop,
    },
  };
}
