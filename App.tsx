import React, { useState, useCallback, useRef, useEffect } from 'react';
import { ImageExtractor } from './components/ImageExtractor';
import { extractTextFromImage } from './services/geminiService';

declare const pdfjsLib: any;
declare const JSZip: any;

interface SelectionBox {
    left: number;
    top: number;
    width: number;
    height: number;
}

interface ExtractedResult {
    pageNumber: number;
    text: string;
}

const UploadIcon: React.FC<{className?: string}> = ({ className }) => (
    <svg xmlns="http://www.w3.org/2000/svg" className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
    </svg>
);

const DownloadIcon: React.FC<{className?: string}> = ({ className }) => (
    <svg xmlns="http://www.w3.org/2000/svg" className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
    </svg>
);

const App: React.FC = () => {
    const [pdfFile, setPdfFile] = useState<File | null>(null);
    const [numPages, setNumPages] = useState<number>(0);
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [pageImageUrls, setPageImageUrls] = useState<string[]>([]);
    
    const [extractedResults, setExtractedResults] = useState<ExtractedResult[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [loadingMessage, setLoadingMessage] = useState<string>('');
    const [error, setError] = useState<string | null>(null);
    
    const fileInputRef = useRef<HTMLInputElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        if (!pdfFile) return;

        const processPdf = async () => {
            setIsLoading(true);
            setLoadingMessage('Processing PDF...');
            setError(null);
            setPageImageUrls([]);
            setExtractedResults([]);
            setCurrentPage(1);

            try {
                pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.5.136/pdf.worker.mjs';

                const arrayBuffer = await pdfFile.arrayBuffer();
                const pdf = await pdfjsLib.getDocument(arrayBuffer).promise;
                setNumPages(pdf.numPages);
                
                const urls: string[] = [];
                for (let i = 1; i <= pdf.numPages; i++) {
                    setLoadingMessage(`Rendering page ${i} of ${pdf.numPages}...`);
                    const page = await pdf.getPage(i);
                    const viewport = page.getViewport({ scale: 1.5 });
                    
                    const canvas = canvasRef.current!;
                    const context = canvas.getContext('2d')!;
                    canvas.height = viewport.height;
                    canvas.width = viewport.width;

                    await page.render({ canvasContext: context, viewport: viewport }).promise;
                    urls.push(canvas.toDataURL('image/png'));
                }
                setPageImageUrls(urls);

            } catch (err) {
                setError(err instanceof Error ? `Failed to process PDF: ${err.message}` : 'An unknown error occurred while processing the PDF.');
                setPdfFile(null);
            } finally {
                setIsLoading(false);
                setLoadingMessage('');
            }
        };

        processPdf();
    }, [pdfFile]);

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file && file.type === 'application/pdf') {
            setPdfFile(file);
        } else {
            setError('Please upload a valid PDF file.');
        }
    };

    const handleRegionSelect = async (data: { selection: SelectionBox, imageClientSize: {width: number, height: number} }) => {
        setIsLoading(true);
        setError(null);
        setExtractedResults([]);

        const results: ExtractedResult[] = [];
        const tempCanvas = document.createElement('canvas');
        const tempCtx = tempCanvas.getContext('2d')!;

        try {
            for (let i = 0; i < numPages; i++) {
                setLoadingMessage(`Extracting text from page ${i + 1} of ${numPages}...`);
                
                const img = await loadImage(pageImageUrls[i]);
                const { selection, imageClientSize } = data;

                const cropX = (selection.left / imageClientSize.width) * img.naturalWidth;
                const cropY = (selection.top / imageClientSize.height) * img.naturalHeight;
                const cropWidth = (selection.width / imageClientSize.width) * img.naturalWidth;
                const cropHeight = (selection.height / imageClientSize.height) * img.naturalHeight;

                tempCanvas.width = cropWidth;
                tempCanvas.height = cropHeight;
                tempCtx.drawImage(img, cropX, cropY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
                
                const croppedImageDataUrl = tempCanvas.toDataURL('image/png');
                const text = await extractTextFromImage(croppedImageDataUrl);
                results.push({ pageNumber: i + 1, text });
            }
            setExtractedResults(results);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An unexpected error occurred during text extraction.');
        } finally {
            setIsLoading(false);
            setLoadingMessage('');
        }
    };

    const loadImage = (src: string): Promise<HTMLImageElement> => {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
        });
    }

    const sanitizeFilename = (name: string): string => {
        return name.replace(/[<>:"/\\|?*]+/g, '').replace(/[\s\n\r]+/g, '_').substring(0, 100) || `page_image`;
    };

    const handleDownloadZip = async () => {
        if (extractedResults.length === 0 || pageImageUrls.length === 0) return;
        
        setIsLoading(true);
        setLoadingMessage('Creating ZIP file...');

        try {
            const zip = new JSZip();
            for (let i = 0; i < pageImageUrls.length; i++) {
                const result = extractedResults.find(r => r.pageNumber === i + 1);
                const pageNumber = i + 1;
                const text = result ? result.text : `page_${pageNumber}`;
                const filename = `${sanitizeFilename(text)}_${pageNumber}.png`;

                const response = await fetch(pageImageUrls[i]);
                const blob = await response.blob();
                
                zip.file(filename, blob);
            }

            const content = await zip.generateAsync({ type: 'blob' });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(content);
            link.download = `${pdfFile?.name.replace('.pdf', '') || 'extracted_pages'}.zip`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(link.href);

        } catch (err) {
            setError(err instanceof Error ? `Failed to create ZIP: ${err.message}` : 'An unknown error occurred while creating the ZIP file.');
        } finally {
            setIsLoading(false);
            setLoadingMessage('');
        }
    };
    
    const triggerFileUpload = () => {
      fileInputRef.current?.click();
    };

    const handlePrevPage = () => setCurrentPage(p => Math.max(1, p - 1));
    const handleNextPage = () => setCurrentPage(p => Math.min(numPages, p + 1));

    const renderContent = () => {
        if (isLoading && !pageImageUrls.length) {
            return (
                <div className="w-full max-w-lg h-64 bg-gray-800 rounded-lg shadow-lg flex items-center justify-center flex-col">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-cyan-400 mb-4"></div>
                    <p className="text-gray-300 text-lg">{loadingMessage}</p>
                </div>
            )
        }

        if (pageImageUrls.length > 0) {
            return (
                <>
                    <ImageExtractor 
                        imageSrc={pageImageUrls[currentPage - 1]} 
                        onRegionSelect={handleRegionSelect} 
                        isProcessing={isLoading} 
                    />
                    <div className="flex items-center gap-4 text-gray-300">
                        <button onClick={handlePrevPage} disabled={currentPage === 1 || isLoading} className="px-4 py-2 bg-gray-700 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-600 transition-colors">Prev</button>
                        <span className="font-semibold">Page {currentPage} of {numPages}</span>
                        <button onClick={handleNextPage} disabled={currentPage === numPages || isLoading} className="px-4 py-2 bg-gray-700 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-600 transition-colors">Next</button>
                    </div>
                </>
            );
        }

        return (
            <div
              onClick={triggerFileUpload}
              className="w-full max-w-lg h-64 bg-gray-800 border-2 border-dashed border-gray-600 rounded-lg flex flex-col justify-center items-center cursor-pointer hover:border-cyan-400 hover:bg-gray-700 transition-all duration-300"
            >
              <UploadIcon className="w-16 h-16 text-gray-500 mb-4" />
              <span className="text-xl font-semibold text-gray-300">Click to Upload PDF</span>
              <p className="text-gray-500">Only .pdf files are accepted</p>
            </div>
        );
    }
    
    return (
        <div className="min-h-screen bg-gray-900 text-gray-100 p-4 sm:p-8 flex flex-col items-center">
            <header className="w-full max-w-5xl text-center mb-8">
                <h1 className="text-4xl sm:text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-500">
                    PDF Region Text Extractor
                </h1>
                <p className="text-gray-400 mt-2 text-lg">Select a region on one page, extract text from all pages, and download them as a ZIP.</p>
            </header>

            <main className="w-full max-w-5xl flex flex-col items-center gap-8">
                {renderContent()}

                <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    accept="application/pdf"
                    className="hidden"
                />

                <canvas ref={canvasRef} className="hidden" />

                {error && <p className="w-full max-w-4xl text-red-400 bg-red-900/50 p-3 rounded-md text-center">{error}</p>}
                
                {isLoading && pageImageUrls.length > 0 && (
                    <div className="w-full max-w-4xl p-6 bg-gray-800 rounded-lg shadow-lg flex items-center justify-center">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-cyan-400 mr-4"></div>
                        <p className="text-gray-300 text-lg">{loadingMessage}</p>
                    </div>
                )}
                
                {extractedResults.length > 0 && !isLoading && (
                    <div className="w-full max-w-4xl p-6 bg-gray-800 rounded-lg shadow-lg">
                        <h2 className="text-2xl font-semibold mb-4 text-cyan-400">Extraction Results</h2>
                        <ul className="space-y-2 max-h-60 overflow-y-auto mb-4 p-2 bg-gray-700/50 rounded-md">
                            {extractedResults.map(result => (
                                <li key={result.pageNumber} className="flex items-start gap-3 font-mono text-sm">
                                    <span className="font-bold text-cyan-400">P.{result.pageNumber}:</span>
                                    <span className="text-gray-200 flex-1 whitespace-pre-wrap break-words">{result.text || '(No text found)'}</span>
                                </li>
                            ))}
                        </ul>
                        <button
                            onClick={handleDownloadZip}
                            className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-purple-600 text-white font-semibold rounded-lg shadow-lg hover:bg-purple-700 transition-all duration-300 transform hover:scale-105"
                        >
                            <DownloadIcon className="w-6 h-6" />
                            Download All Pages as ZIP
                        </button>
                    </div>
                )}
            </main>
        </div>
    );
};

export default App;