import React, { useState, useRef, useCallback } from 'react';
import type { Point } from '../types';

interface SelectionBox {
    left: number;
    top: number;
    width: number;
    height: number;
}

interface ImageExtractorProps {
  imageSrc: string;
  onRegionSelect: (data: {
      selection: SelectionBox;
      imageClientSize: { width: number; height: number; };
  }) => void;
  isProcessing: boolean;
}

const ExtractIcon: React.FC<{className?: string}> = ({ className }) => (
    <svg xmlns="http://www.w3.org/2000/svg" className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
);


export const ImageExtractor: React.FC<ImageExtractorProps> = ({ imageSrc, onRegionSelect, isProcessing }) => {
  const [startPoint, setStartPoint] = useState<Point | null>(null);
  const [endPoint, setEndPoint] = useState<Point | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  const getMouseCoordinates = (e: React.MouseEvent<HTMLDivElement>): Point | null => {
    if (!containerRef.current) return null;
    const rect = containerRef.current.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDrawing(true);
    const coords = getMouseCoordinates(e);
    setStartPoint(coords);
    setEndPoint(coords);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isDrawing) {
      setEndPoint(getMouseCoordinates(e));
    }
  };

  const handleDrawEnd = () => {
    setIsDrawing(false);
  };

  const getSelectionBox = (): SelectionBox | null => {
    if (!startPoint || !endPoint) return null;
    const left = Math.min(startPoint.x, endPoint.x);
    const top = Math.min(startPoint.y, endPoint.y);
    const width = Math.abs(startPoint.x - endPoint.x);
    const height = Math.abs(startPoint.y - endPoint.y);
    return { left, top, width, height };
  };
  
  const selectionBox = getSelectionBox();
  const hasSelection = selectionBox && selectionBox.width > 5 && selectionBox.height > 5;

  const handleExtractClick = useCallback(() => {
    if (selectionBox && hasSelection && containerRef.current) {
      onRegionSelect({
        selection: selectionBox,
        imageClientSize: {
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        }
      });
    }
  }, [selectionBox, hasSelection, onRegionSelect]);

  return (
    <div className="w-full max-w-4xl mx-auto flex flex-col items-center gap-6">
      <div 
        className="relative w-full select-none border-2 border-dashed border-gray-600 rounded-lg overflow-hidden cursor-crosshair"
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleDrawEnd}
        onMouseLeave={handleDrawEnd}
        role="img"
        aria-label="Image viewer for region selection"
      >
        <img src={imageSrc} alt="PDF page for selection" className="w-full h-auto pointer-events-none" />
        {selectionBox && (
          <div
            className="absolute border-2 border-cyan-400 bg-cyan-400 bg-opacity-30 pointer-events-none"
            style={{
              left: `${selectionBox.left}px`,
              top: `${selectionBox.top}px`,
              width: `${selectionBox.width}px`,
              height: `${selectionBox.height}px`,
            }}
            aria-hidden="true"
          />
        )}
      </div>
      <button
        onClick={handleExtractClick}
        disabled={!hasSelection || isProcessing}
        className="flex items-center justify-center gap-2 px-6 py-3 bg-cyan-600 text-white font-semibold rounded-lg shadow-lg hover:bg-cyan-700 disabled:bg-gray-500 disabled:cursor-not-allowed transition-all duration-300 transform hover:scale-105 disabled:scale-100"
      >
        <ExtractIcon className="w-6 h-6" />
        {isProcessing ? 'Processing...' : 'Extract from this Region on All Pages'}
      </button>
    </div>
  );
};