export const FoodMark = ({ type }: { type: 'veg' | 'nonveg' | 'egg' }) => {
  const color = { veg: '#16865a', nonveg: '#b42318', egg: '#b7791f' }[type];
  return <span role="img" aria-label={{ veg: 'Veg', nonveg: 'Non-veg', egg: 'Egg' }[type]} className="mr-1 inline-grid size-4 place-items-center rounded-[3px] border-2 align-middle" style={{ borderColor: color }}><span className="size-1.5 rounded-full" style={{ background: color }} /></span>;
};
