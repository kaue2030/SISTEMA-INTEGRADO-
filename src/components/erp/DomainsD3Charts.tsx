import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import type {
  SubscriptionByTypeBar,
  SubscriptionChartSlice,
  SubscriptionSummaryCategory,
} from '../../utils/facturascriptsMath';

interface DomainsD3ChartsProps {
  slices: SubscriptionChartSlice[];
  byType: SubscriptionByTypeBar[];
  totalSubscriptions: number;
  selectedCategory: SubscriptionSummaryCategory | 'all';
  onSelectCategory: (cat: SubscriptionSummaryCategory | 'all') => void;
}

export default function DomainsD3Charts({
  slices,
  byType,
  totalSubscriptions,
  selectedCategory,
  onSelectCategory,
}: DomainsD3ChartsProps) {
  const donutRef = useRef<SVGSVGElement | null>(null);
  const barRef = useRef<SVGSVGElement | null>(null);

  const [hoveredSlice, setHoveredSlice] = useState<SubscriptionChartSlice | null>(null);
  const [hoveredBar, setHoveredBar] = useState<{
    tipo: string;
    seriesLabel: string;
    value: number;
    total: number;
  } | null>(null);

  // 1. D3 Donut Chart: Estado de suscripciones (Activas vs Próximas a vencer vs Vencidas)
  useEffect(() => {
    const svgEl = donutRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const size = 220;
    const radius = 92;
    const innerRadius = 56;
    const nonZeroSlices = slices.filter((s) => s.count > 0);

    const g = svg
      .attr('viewBox', `0 0 ${size} ${size}`)
      .append('g')
      .attr('transform', `translate(${size / 2}, ${size / 2})`);

    if (nonZeroSlices.length === 0) {
      g.append('circle')
        .attr('r', (radius + innerRadius) / 2)
        .attr('fill', 'none')
        .attr('stroke', '#E6E6EC')
        .attr('stroke-width', radius - innerRadius);
    } else {
      const pie = d3
        .pie<SubscriptionChartSlice>()
        .value((d) => d.count)
        .sort(null)
        .padAngle(nonZeroSlices.length > 1 ? 0.03 : 0);

      const arc = d3
        .arc<d3.PieArcDatum<SubscriptionChartSlice>>()
        .innerRadius(innerRadius)
        .outerRadius((d) =>
          selectedCategory === d.data.key ? radius + 5 : radius
        )
        .cornerRadius(3);

      const hoverArc = d3
        .arc<d3.PieArcDatum<SubscriptionChartSlice>>()
        .innerRadius(innerRadius)
        .outerRadius(radius + 6)
        .cornerRadius(3);

      const paths = g
        .selectAll<SVGPathElement, d3.PieArcDatum<SubscriptionChartSlice>>('path.slice')
        .data(pie(nonZeroSlices))
        .enter()
        .append('path')
        .attr('class', 'slice')
        .attr('d', (d) => arc(d) ?? '')
        .attr('fill', (d) => d.data.color)
        .attr('stroke', '#FFFFFF')
        .attr('stroke-width', 1.5)
        .style('cursor', 'pointer')
        .style('opacity', (d) =>
          selectedCategory === 'all' || selectedCategory === d.data.key ? 1 : 0.42
        );

      paths
        .on('mouseenter', function (_event, d) {
          d3.select(this).attr('d', hoverArc(d) ?? '');
          setHoveredSlice(d.data);
        })
        .on('mouseleave', function (_event, d) {
          d3.select(this).attr('d', arc(d) ?? '');
          setHoveredSlice(null);
        })
        .on('click', (_event, d) => {
          onSelectCategory(selectedCategory === d.data.key ? 'all' : d.data.key);
        });
    }

    // Center summary text inside donut
    g.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '-0.15em')
      .attr('fill', '#08080A')
      .style('font-size', '24px')
      .style('font-weight', '600')
      .style('font-family', "'Outfit', system-ui, sans-serif")
      .text(String(hoveredSlice ? hoveredSlice.count : totalSubscriptions));

    g.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '1.35em')
      .attr('fill', '#8C8C96')
      .style('font-size', '11px')
      .style('font-weight', '500')
      .style('font-family', "'Outfit', system-ui, sans-serif")
      .text(hoveredSlice ? `${hoveredSlice.pct}%` : 'Suscripciones');
  }, [slices, totalSubscriptions, selectedCategory, hoveredSlice, onSelectCategory]);

  // 2. D3 Stacked Bar Chart: Suscripciones Activas vs Próximas a vencer vs Vencidas por Tipo
  useEffect(() => {
    const svgEl = barRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const width = 460;
    const height = 228;
    const margin = { top: 16, right: 16, bottom: 32, left: 36 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    svg.attr('viewBox', `0 0 ${width} ${height}`);

    const g = svg.append('g').attr('transform', `translate(${margin.left}, ${margin.top})`);

    const x = d3
      .scaleBand<string>()
      .domain(byType.map((d) => d.tipo))
      .range([0, innerW])
      .padding(0.42);

    const maxTotal = Math.max(1, d3.max(byType, (d) => d.total) ?? 1);
    const y = d3.scaleLinear().domain([0, maxTotal]).nice(Math.min(maxTotal, 5)).range([innerH, 0]);

    // Subtle horizontal gridlines
    const ticks = y.ticks(Math.min(maxTotal, 5)).filter((t) => Number.isInteger(t));
    g.append('g')
      .attr('class', 'grid')
      .selectAll('line')
      .data(ticks)
      .enter()
      .append('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .attr('stroke', '#E6E6EC')
      .attr('stroke-dasharray', '2,2');

    // X & Y Axes
    const xAxis = d3.axisBottom(x).tickSizeOuter(0);
    g.append('g')
      .attr('transform', `translate(0, ${innerH})`)
      .call(xAxis)
      .call((axis) => axis.select('.domain').attr('stroke', '#D4D4DA'))
      .call((axis) =>
        axis
          .selectAll('text')
          .attr('fill', '#08080A')
          .style('font-size', '11px')
          .style('font-weight', '600')
          .style('font-family', "'Outfit', system-ui, sans-serif")
      );

    const yAxis = d3.axisLeft(y).tickValues(ticks).tickFormat(d3.format('d')).tickSizeOuter(0);
    g.append('g')
      .call(yAxis)
      .call((axis) => axis.select('.domain').attr('stroke', '#D4D4DA'))
      .call((axis) =>
        axis
          .selectAll('text')
          .attr('fill', '#8C8C96')
          .style('font-size', '10px')
          .style('font-family', "'JetBrains Mono', ui-monospace, monospace")
      );

    const keys = ['activas', 'proximas', 'vencidas'] as const;
    const seriesMeta: Record<(typeof keys)[number], { label: string; color: string }> = {
      activas: { label: 'Activas (al día >30d)', color: '#A1A1AA' },
      proximas: { label: 'Próximas a vencer (≤30d)', color: '#52525A' },
      vencidas: { label: 'Vencidas', color: '#000000' },
    };

    const stackGen = d3.stack<SubscriptionByTypeBar>().keys(keys);
    const stackedData = stackGen(byType);

    for (const layer of stackedData) {
      const key = layer.key as (typeof keys)[number];
      const meta = seriesMeta[key];

      g.selectAll<SVGRectElement, d3.SeriesPoint<SubscriptionByTypeBar>>(`rect.bar-${key}`)
        .data(layer)
        .enter()
        .append('rect')
        .attr('class', `bar-${key}`)
        .attr('x', (d) => x(d.data.tipo) ?? 0)
        .attr('y', (d) => y(d[1]))
        .attr('height', (d) => Math.max(0, y(d[0]) - y(d[1])))
        .attr('width', x.bandwidth())
        .attr('fill', meta.color)
        .attr('rx', 2)
        .style('cursor', 'pointer')
        .on('mouseenter', function (_event, d) {
          d3.select(this).style('opacity', 0.85);
          setHoveredBar({
            tipo: d.data.tipo,
            seriesLabel: meta.label,
            value: d[1] - d[0],
            total: d.data.total,
          });
        })
        .on('mouseleave', function () {
          d3.select(this).style('opacity', 1);
          setHoveredBar(null);
        });
    }

    // Total count labels above each bar
    g.selectAll<SVGTextElement, SubscriptionByTypeBar>('text.bar-total')
      .data(byType)
      .enter()
      .append('text')
      .attr('class', 'bar-total')
      .attr('x', (d) => (x(d.tipo) ?? 0) + x.bandwidth() / 2)
      .attr('y', (d) => y(d.total) - 5)
      .attr('text-anchor', 'middle')
      .attr('fill', '#08080A')
      .style('font-size', '11px')
      .style('font-weight', '700')
      .style('font-family', "'Outfit', system-ui, sans-serif")
      .text((d) => (d.total > 0 ? String(d.total) : '0'));
  }, [byType]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      {/* Gráfico Donut D3 */}
      <section className="lg:col-span-6 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col">
        <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#08080A]">
              Estado de suscripciones (D3 Donut)
            </h2>
          </div>
          {selectedCategory !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectCategory('all')}
              className="text-xs font-semibold text-[#08080A] hover:underline whitespace-nowrap shrink-0"
            >
              Ver todas
            </button>
          )}
        </div>

        <div className="p-5 flex-1 flex flex-col sm:flex-row items-center gap-6">
          <div className="w-[210px] h-[210px] shrink-0">
            <svg
              ref={donutRef}
              role="img"
              aria-label="Gráfico D3 de distribución de suscripciones por estado: activas al día, próximas a vencer en 30 días y vencidas"
              className="w-full h-full"
            />
          </div>

          <div className="flex-1 w-full space-y-2.5 text-xs">
            {slices.map((slice) => {
              const isSelected = selectedCategory === slice.key;
              return (
                <button
                  key={slice.key}
                  type="button"
                  onClick={() => onSelectCategory(isSelected ? 'all' : slice.key)}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-[#DCDCE0] border-[#000000]'
                      : 'bg-[#FAFAFC] border-[#E6E6EC] hover:bg-[#E9E9E9]/70'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: slice.color }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-[#08080A] truncate">{slice.label}</span>
                  </div>
                  <div className="font-mono tabular-nums text-right shrink-0">
                    <span className="font-bold text-[#08080A]">{slice.count}</span>
                    <span className="text-[#8C8C96] ml-1.5">({slice.pct.toFixed(1)}%)</span>
                  </div>
                </button>
              );
            })}

            <div className="pt-2 text-xs text-[#8C8C96] font-mono tabular-nums flex items-center justify-between border-t border-[#E6E6EC]">
              <span>{hoveredSlice ? `Detalle: ${hoveredSlice.label}` : 'Importe anualizado activo'}</span>
              <span className="font-semibold text-[#08080A]">
                {hoveredSlice
                  ? `${hoveredSlice.revenue.toFixed(2)} €`
                  : `${slices.reduce((acc, s) => acc + s.revenue, 0).toFixed(2)} €`}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Gráfico Barras Apiladas D3 */}
      <section className="lg:col-span-6 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col">
        <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#08080A] truncate">
            Próximas vs. Activas por servicio (D3 Barras)
          </h2>
          <span className="text-xs font-mono tabular-nums text-[#8C8C96] whitespace-nowrap shrink-0">
            {hoveredBar
              ? `${hoveredBar.tipo} · ${hoveredBar.seriesLabel}: ${hoveredBar.value}/${hoveredBar.total}`
              : 'Ventana: 30 días'}
          </span>
        </div>

        <div className="p-5 flex-1 flex flex-col justify-between gap-3">
          <div className="w-full">
            <svg
              ref={barRef}
              role="img"
              aria-label="Gráfico D3 de barras apiladas comparando suscripciones activas, próximas a vencer en 30 días y vencidas según tipo de servicio"
              className="w-full h-[220px]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E6E6EC] text-xs text-[#52525A]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#A1A1AA]" aria-hidden="true" />
                Activas (&gt;30d)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#52525A]" aria-hidden="true" />
                Próximas (≤30d)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#000000]" aria-hidden="true" />
                Vencidas
              </span>
            </div>
            <span className="font-mono tabular-nums text-[#8C8C96]">
              Total: {totalSubscriptions}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
