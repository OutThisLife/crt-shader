import { useEffect, useMemo, useRef, useState } from 'react';
import { CRTRenderer, resolveSettings, PRESETS } from 'crt-shader';
import inventory from '../gallery-inventory.json';
import { loadImage, outputSize, prepareGalleryInput } from './gallery-input.jsx';
import { captureGalleryMedia, InspectableSurface, InspectHint } from './GalleryViewer.jsx';

function Comparison({ row, mode = 'compare', preset = 'reference' }) {
  const element = useRef(null);
  const before = useRef(null);
  const output = useRef(null);
  const reference = useRef(null);
  const title = row.reference ? 'Peach' : row.title;
  const { width, height } = outputSize(row);
  const capture = canvas => {
    if (element.current.dataset.rendered !== 'true') {
      throw new Error(element.current.dataset.error ? 'This preview could not be rendered.' : 'This preview is still loading. Try again in a moment.');
    }
    return captureGalleryMedia(canvas.current);
  };
  return <section ref={element} className={`crt-comparison crt-mode-${mode}`} data-example={row.id}>
    <h3>{title}</h3>
    <div className={`crt-panels${row.reference ? ' crt-panels-reference' : ''}`}>
      <figure className="crt-source-panel">
        <figcaption>{row.reference ? 'Article pixels' : row.photo ? 'Original photograph' : 'Source pixels'}</figcaption>
        <InspectableSurface label={`${title}: source image`} capture={() => capture(before)} style={{ aspectRatio: `${width} / ${height}` }}>
          <canvas ref={before} data-before width={width} height={height} aria-label={`${row.title}: source image`} />
        </InspectableSurface>
      </figure>
      {row.reference && <figure className="crt-reference-panel">
        <figcaption>CRT photograph</figcaption>
        <InspectableSurface label="Peach: CRT photograph" capture={() => captureGalleryMedia(reference.current)} style={{ aspectRatio: `${width} / ${height}` }}>
          <img ref={reference} src={row.articleReference.path} width={width} height={height} alt="Peach on a CRT display" />
        </InspectableSurface>
      </figure>}
      <figure className="crt-output-panel">
        <figcaption>crt-shader · {preset}</figcaption>
        <InspectableSurface label={`${title}: CRT output`} capture={() => capture(output)} style={{ aspectRatio: `${width} / ${height}` }}>
          <canvas ref={output} data-output width={width} height={height} aria-label={`${row.title}: live CRT shader reconstruction`} />
        </InspectableSurface>
      </figure>
    </div>
    <p className="crt-caption">
      {row.nativeDimensions.join(' × ')} input · {width} × {height} output
      {' · '}<a href={row.article?.url || row.source.url || row.sourceURLs[0] || '/CREDITS'}>Source</a>
      {row.license.identifier === 'CC0-1.0' && ' · CC0 artwork'}
    </p>
    {(row.limitations.length > 0 || row.articleReference) && <details>
      <summary>Image notes</summary>
      {row.reference && <p>
        Input: <a href={row.source.url}>Peach sprite</a> from the follow-up article.
        Its palette differs from the earlier image.
        Photograph credit: <a href={row.articleReference.originalPostURL}>CRTpixels</a>,
        reproduced by <a href={row.articleReference.articleURL}>Datagubbe</a>.
      </p>}
      {row.articleReference && !row.reference && <figure>
        <InspectableSurface label={`${row.title}: article comparison`} capture={() => captureGalleryMedia(reference.current)}>
          <img ref={reference} src={row.articleReference.path} loading="lazy" alt={`${row.title}: article comparison`} />
        </InspectableSurface>
        <figcaption>Article comparison, with different framing</figcaption>
      </figure>}
      <ul>{row.limitations.map(note => <li key={note}>{note}</li>)}</ul>
      <p>{row.license.notice}</p>
    </details>}
    <p className="crt-row-error" role="alert" hidden />
  </section>;
}

export default function ComparisonGallery({ only }) {
  const root = useRef(null);
  const [category,setCategory]=useState('all');
  const [preset,setPreset]=useState('reference');
  const [mode,setMode]=useState('crt');
  const rows = useMemo(() => inventory.rows.filter(row => only ? row.id===only : row.reference || category==='all' || (category==='photos'?row.photo:category==='patterns'?row.id.startsWith('test-'):!row.photo&&!row.id.startsWith('test-'))), [only,category]);
  const [columns, setColumns] = useState(3);
  const [error, setError] = useState('');

  useEffect(() => {
    let renderer;
    let alive = true;
    try { renderer = new CRTRenderer({ cacheBytes: 0 }); }
    catch (failure) { setError(failure.message); return; }
    const settings = resolveSettings(preset);
    const elements = [...root.current.querySelectorAll('[data-example]')];
    const byId = new Map(rows.map(row => [row.id, row]));

    async function render(element) {
      const row = byId.get(element.dataset.example);
      try {
        const { source, original } = await prepareGalleryInput(row);
        const article = row.reference ? await loadImage(row.article.imagePath) : null;
        if (!alive) return;
        const before = element.querySelector('[data-before]');
        const output = element.querySelector('[data-output]');
        const { width, height } = outputSize(row);
        if (row.reference) {
          before.width = row.articleReference.parentCrop[0];
          before.height = row.articleReference.dimensions[1];
          before.getContext('2d').drawImage(article, 0, 0, before.width, before.height, 0, 0, before.width, before.height);
        } else {
          before.width = row.photo ? width : source.width;
          before.height = row.photo ? height : source.height;
          const context = before.getContext('2d');
          context.imageSmoothingEnabled = row.photo;
          context.drawImage(row.photo ? original : source, 0, 0, before.width, before.height);
          if (!row.photo) before.style.imageRendering = 'pixelated';
        }
        renderer.render(source, output, settings, {
          width, height, view: row.reconstruction.view, sourceVersion: 0,
        });
        element.dataset.rendered = 'true';
        element.dataset.inputSize = `${source.width}x${source.height}`;
      } catch (failure) {
        if (!alive) return;
        element.dataset.error = 'true';
        const message = element.querySelector('.crt-row-error');
        message.hidden = false;
        message.textContent = `Unable to render ${row.title}: ${failure.message}`;
      }
    }

    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) if (isIntersecting) {
        observer.unobserve(target);
        void render(target);
      }
    }, { rootMargin: '500px' });
    for (const element of elements) {element.dataset.rendered='false';observer.observe(element);}
    return () => { alive = false; observer.disconnect(); renderer.dispose(); };
  }, [rows,preset]);

  const hero=rows.find(row=>row.reference);
  return <div ref={root} className="crt-gallery not-content" data-gallery-count={rows.length}>
    {hero&&<div className="crt-gallery-hero"><Comparison row={hero} preset={preset}/></div>}
    <div className="crt-gallery-toolbar gpc">
      <label>Preset<select aria-label="CRT preset" value={preset} onChange={event=>setPreset(event.target.value)}>{Object.keys(PRESETS).map(name=><option key={name}>{name}</option>)}</select></label>
      {!only&&<>
        <label>Images<select aria-label="Gallery images" value={category} onChange={event=>setCategory(event.target.value)}><option value="all">All images</option><option value="pixels">Pixel art</option><option value="photos">Photos</option><option value="patterns">Test patterns</option></select></label>
        <div className="gpc-choice" role="group" aria-label="Gallery view"><span className="gpc-key">View</span><div className="gpc-seg">{[['crt','CRT'],['compare','Compare']].map(([value,label])=><label key={value}><input type="radio" name="view" value={value} checked={mode===value} onChange={()=>setMode(value)}/><span>{label}</span></label>)}</div></div>
        <div className="gpc-choice crt-columns-control" role="group" aria-label="Gallery columns"><span className="gpc-key">Columns</span><div className="gpc-seg">{[1,2,3,4].map(value=><label key={value}><input type="radio" name="columns" value={value} checked={columns===value} onChange={()=>setColumns(value)}/><span>{value}</span></label>)}</div></div>
      </>}
      <InspectHint />
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="crt-gallery-grid" style={{ '--crt-columns': columns }}>
      {rows.filter(row=>!row.reference).map(row => <Comparison key={row.id} row={row} mode={only?'compare':mode} preset={preset}/>)}
    </div>
  </div>;
}
