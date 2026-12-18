// ════════════════════════════════════════════════════════════════════════════════════════════════
// FilterGrid — a dense list grid: bold heading row, a filter box under every column (typing narrows
// the rows, case-insensitive, all boxes together), a red record count, striped rows, a highlighted
// selected row, and Excel-style cell copy (click or drag cells, Ctrl/Cmd+C). Used by the vendor lists.
// columns: [{key, label, get(row)→text to filter on, render(row)→cell (default: get), align,
//            width, mono, noFilter}]
// props: rows, rowKey(row), columns, actions(row)→node (last column, no filter), countIn (column key
//        whose heading shows the count; default the second column), emptyText, maxHeight,
//        onRowOpen(row) (double-click / Enter), footer(shownRows)→node.
// ════════════════════════════════════════════════════════════════════════════════════════════════
function FilterGrid({rows,rowKey,columns,actions,countIn,emptyText,maxHeight,onRowOpen,footer}){
  const h=React.createElement;
  const memId='fg_'+(columns||[]).filter(Boolean).map(c=>c.key).join('.');
  const [f,setF]=useState(()=>typeof gridMemGet==='function'?gridMemGet(memId):{});
  useEffect(()=>{if(typeof gridMemSet==='function')gridMemSet(memId,f);},[f]);
  const [sel,setSel]=useState(null);
  const wrapRef=useRef(null);
  const cells=useExcelCellRange(wrapRef);
  const text=(c,r)=>String((c.get?c.get(r):r[c.key])??'');
  const phone=typeof useIsPhone==='function'?useIsPhone():false;
  const active=columns.filter(c=>!c.noFilter&&String(f[c.key]||'').trim());
  const qAll=String(f.__q||'').trim().toLowerCase();
  const shown=(rows||[]).filter(r=>active.every(c=>text(c,r).toLowerCase().includes(String(f[c.key]).trim().toLowerCase()))&&(!qAll||columns.some(c=>text(c,r).toLowerCase().includes(qAll))));
  const countKey=countIn||(columns[1]||columns[0]).key;
  const n=shown.length,all=(rows||[]).length;
  const countTxt=(n===all?n:n+' of '+all)+' record'+(all===1?'':'s');
  const anyFilter=active.length>0||!!qAll;
  return h('div',{className:'fgrid-box'},
    phone&&h('input',{type:'search',className:'form-control ux-phone-search',placeholder:'Search '+countTxt,value:f.__q||'',onChange:e=>{const v=e.target.value;setF(p=>({...p,__q:v}));}}),
    h('div',{className:'table-wrap fgrid-wrap',ref:wrapRef,style:{maxHeight:maxHeight||'62vh'}},
      h('table',phone?{className:'fgrid'}:{className:'fgrid','data-no-mcards':''}, // always a table (scrolls sideways when narrow), never phone cards
        h('thead',null,
          h('tr',null,columns.map(c=>h('th',{key:c.key,'data-label':c.label,style:{width:c.width,textAlign:'center'}},c.label,c.key===countKey&&h('span',{className:'fgrid-count'},' '+countTxt))),
            actions&&h('th',{key:'__act','data-label':'',style:{width:1}},anyFilter?h('button',{type:'button',className:'fgrid-clear',onClick:()=>setF({}),title:'Clear every filter'},'Clear filters'):'')),
          h('tr',{className:'fgrid-filters','data-filter-row':''},columns.map(c=>h('th',{key:c.key},c.noFilter?null:
            h('input',{type:'search',value:f[c.key]||'','aria-label':'Filter '+c.label,placeholder:c.label,onChange:e=>{const v=e.target.value;setF(p=>({...p,[c.key]:v}));}}))),
            actions&&h('th',{key:'__act'}))),
        h('tbody',null,n===0
          ?h('tr',null,h('td',{colSpan:columns.length+(actions?1:0),className:'fgrid-empty'},all===0?(emptyText||'Nothing here yet.'):'No rows match these filters.'))
          :shown.map((r,i)=>{const k=rowKey(r);
            return h('tr',{key:k,className:sel===k?'fgrid-sel':'',tabIndex:0,
              onClick:()=>setSel(k),onDoubleClick:()=>onRowOpen&&onRowOpen(r),onKeyDown:e=>{if(e.key==='Enter'&&onRowOpen&&e.target===e.currentTarget)onRowOpen(r);}},
              columns.map((c,ci)=>h('td',{key:c.key,'data-xr':i,'data-xc':ci,className:(c.mono?'fgrid-mono ':'')+(cells.isSelected(i,ci)?'fgrid-cell-sel':''),style:{textAlign:c.align||'left'}},
                c.render?c.render(r):(text(c,r)||'—'))),
              actions&&h('td',{key:'__act',className:'fgrid-act'},actions(r)));}))
      )),
    footer&&h('div',{className:'fgrid-foot'},footer(shown)),
    cells.Toolbar());
}
