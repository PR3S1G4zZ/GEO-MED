import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OptionChecklist } from './OptionChecklist';

const OPTIONS = ['Extintores', 'Botiquín'] as const;

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <OptionChecklist
        legend="Medidas"
        idPrefix="m"
        options={OPTIONS}
        value={value}
        onChange={setValue}
        otherPlaceholder="Otra medida"
      />
      <output data-testid="valor">{value}</output>
    </>
  );
}

describe('OptionChecklist', () => {
  it('guarda las opciones marcadas en el orden de la lista, separadas por punto y coma', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByLabelText('Botiquín'));
    await user.click(screen.getByLabelText('Extintores'));

    expect(screen.getByTestId('valor')).toHaveTextContent('Extintores; Botiquín');
    await user.click(screen.getByLabelText('Extintores'));
    expect(screen.getByTestId('valor')).toHaveTextContent(/^Botiquín$/);
  });

  it('conserva el texto libre de una ficha antigua bajo "Otro" y deja escribir espacios', async () => {
    const user = userEvent.setup();
    render(<Harness initial="Sendero señalizado" />);

    expect(screen.getByLabelText('Otro')).toBeChecked();
    const other = screen.getByLabelText('Medidas: otro');
    expect(other).toHaveValue('Sendero señalizado');

    await user.type(other, ' y guardas');
    expect(other).toHaveValue('Sendero señalizado y guardas');
    expect(screen.getByTestId('valor')).toHaveTextContent('Sendero señalizado y guardas');

    await user.click(screen.getByLabelText('Otro'));
    expect(screen.getByTestId('valor')).toHaveTextContent(/^$/);
  });

  it('un punto y coma escrito en "Otro" no parte la respuesta en dos opciones', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByLabelText('Otro'));
    await user.type(screen.getByLabelText('Medidas: otro'), 'a;b');

    expect(screen.getByTestId('valor')).toHaveTextContent('a,b');
  });
});
